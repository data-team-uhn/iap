/*
 * Copyright 2026 DATA @ UHN. See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package io.uhndata.iap.workflows.internal;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import javax.jcr.Binary;
import javax.jcr.Node;
import javax.jcr.NodeIterator;
import javax.jcr.RepositoryException;
import javax.jcr.Session;
import javax.jcr.Value;

import org.apache.commons.codec.digest.DigestUtils;
import org.apache.jackrabbit.oak.spi.commit.EditorProvider;
import org.apache.sling.api.resource.LoginException;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ResourceResolverFactory;
import org.apache.sling.api.resource.observation.ResourceChange;
import org.apache.sling.api.resource.observation.ResourceChangeListener;
import org.apache.sling.commons.scheduler.ScheduleOptions;
import org.apache.sling.commons.scheduler.Scheduler;
import org.osgi.framework.BundleContext;
import org.osgi.framework.FrameworkEvent;
import org.osgi.framework.FrameworkListener;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Deactivate;
import org.osgi.service.component.annotations.Reference;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import edu.umd.cs.findbugs.annotations.SuppressFBWarnings;
import io.uhndata.iap.utils.VersioningUtils;
import io.uhndata.iap.workflows.ParseProblems;
import io.uhndata.iap.workflows.api.WorkflowFailedException;
import io.uhndata.iap.workflows.models.WorkflowVersion;

/**
 * Parses the authoritative diagrams that {@link BpmnXmlSyncEditor} missed. A diagram written while the editor was
 * not registered was never parsed. One parsed before a vocabulary entry it uses was installed has parse problems
 * that blame the vocabulary. This component finds such versions and gives each a new {@code revision}, which makes
 * the editor parse its diagram in the same commit.
 *
 * <p>It scans when it activates, which waits for the editor's provider, and once more when the framework has
 * started. A change under {@code /WorkflowTypes} schedules a scan a moment later, off the thread that delivers the
 * changes. A module loading its vocabulary entries one by one then causes one scan.</p>
 *
 * <p>Oak adds the editor to its commit hook when it hears of the provider, which may be after this component
 * activates. A version the editor did not parse is looked for again a little later, a few times.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(immediate = true, service = ResourceChangeListener.class, property = {
    ResourceChangeListener.PATHS + "=" + BpmnXmlReconciler.WORKFLOW_TYPES_PATH,
    ResourceChangeListener.CHANGES + "=ADDED",
    ResourceChangeListener.CHANGES + "=CHANGED",
    ResourceChangeListener.CHANGES + "=REMOVED"
})
public final class BpmnXmlReconciler implements ResourceChangeListener, FrameworkListener
{
    /** Where the vocabulary a diagram is parsed against lives. */
    static final String WORKFLOW_TYPES_PATH = "/WorkflowTypes";

    /** The name the next scan is scheduled under, so that it replaces itself rather than accumulating. */
    static final String SCAN_JOB_NAME = "BpmnXmlReconciler.scan";

    /** How many scans in a row may leave a diagram unparsed before this component gives up. */
    static final int MAX_RETRIES = 6;

    private static final long RETRY_DELAY_MILLIS = 10_000;

    private static final long CHANGE_DELAY_MILLIS = 2_000;

    private static final Logger LOGGER = LoggerFactory.getLogger(BpmnXmlReconciler.class);

    private final ResourceResolverFactory resolverFactory;

    private final Scheduler scheduler;

    private int retries;

    private volatile boolean deactivated;

    /**
     * Scans once the editor is there to parse what the scan finds.
     *
     * @param resolverFactory opens the workflow engine's service session
     * @param syncEditor the provider of {@link BpmnXmlSyncEditor}, required only so that this component waits for it
     * @param scheduler runs the next scan when the editor did not parse a diagram
     * @param context the bundle context, to hear when the framework has started
     */
    @Activate
    @SuppressFBWarnings(value = "EI_EXPOSE_REP2",
        justification = "An OSGi service, shared by design; SpotBugs takes it for mutable state from its method names")
    public BpmnXmlReconciler(@Reference final ResourceResolverFactory resolverFactory,
        @Reference(target = "(component.name=io.uhndata.iap.workflows.internal.BpmnXmlSyncEditorProvider)")
        final EditorProvider syncEditor, @Reference final Scheduler scheduler, final BundleContext context)
    {
        this.resolverFactory = resolverFactory;
        this.scheduler = scheduler;
        context.addFrameworkListener(this);
        scan();
    }

    /**
     * Stops listening for the framework, and drops a scan still to come. A scan in progress finishes first.
     *
     * @param context the bundle context the listener was added through
     */
    @Deactivate
    public synchronized void deactivate(final BundleContext context)
    {
        this.deactivated = true;
        context.removeFrameworkListener(this);
        this.scheduler.unschedule(SCAN_JOB_NAME);
    }

    @Override
    public void frameworkEvent(final FrameworkEvent event)
    {
        if (event.getType() == FrameworkEvent.STARTED) {
            scan();
        }
    }

    @Override
    public void onChange(final List<ResourceChange> changes)
    {
        scheduleScan(CHANGE_DELAY_MILLIS);
    }

    /**
     * Gives every stale version a new revision, one commit each. A version that cannot be read or committed is
     * logged, and the scan goes on. Once deactivated, it does nothing.
     */
    synchronized void scan()
    {
        if (this.deactivated) {
            return;
        }
        try (ResourceResolver resolver = this.resolverFactory.getServiceResourceResolver(
            Map.of(ResourceResolverFactory.SUBSERVICE, WorkflowEngineImpl.SUBSERVICE_NAME))) {
            final Session session = Objects.requireNonNull(resolver.adaptTo(Session.class));
            final List<String> stale = new ArrayList<>();
            for (final NodeIterator children = session.getRootNode().getNodes(); children.hasNext();) {
                collectStaleUnderHomepage(children.nextNode(), stale);
            }
            requestReparses(resolver, session, stale);
        } catch (final LoginException | RepositoryException | RuntimeException e) {
            LOGGER.error("Failed to look for workflow diagrams that need parsing: {}", e.getMessage(), e);
        }
    }

    private static void collectStaleUnderHomepage(final Node node, final List<String> stale)
        throws RepositoryException
    {
        final String path = node.getPath();
        try {
            if (node.hasProperty(BpmnXmlSyncEditor.CHILD_NODE_TYPE_PROPERTY)
                && BpmnXmlSyncEditor.WORKFLOW_DEFINITION_TYPE.equals(
                    node.getProperty(BpmnXmlSyncEditor.CHILD_NODE_TYPE_PROPERTY).getString())) {
                collectStale(node, stale);
            }
        } catch (final RepositoryException | RuntimeException e) {
            LOGGER.warn("Skipped {} while looking for workflow diagrams that need parsing: {}", path, e.getMessage(),
                e);
        }
    }

    /**
     * Finds the stale versions under a node, at any depth. A version's own children are not searched.
     *
     * @param node the node to search under
     * @param stale receives the paths of the stale versions
     */
    private static void collectStale(final Node node, final List<String> stale)
        throws RepositoryException
    {
        for (final NodeIterator children = node.getNodes(); children.hasNext();) {
            final Node child = children.nextNode();
            final String path = child.getPath();
            try {
                if (!child.isNodeType(BpmnXmlSyncEditor.WORKFLOW_VERSION_TYPE)) {
                    collectStale(child, stale);
                } else if (isStale(child)) {
                    stale.add(path);
                }
            } catch (final RepositoryException | IOException | RuntimeException e) {
                LOGGER.warn("Skipped {} while looking for workflow diagrams that need parsing: {}", path,
                    e.getMessage(), e);
            }
        }
    }

    /**
     * Whether a version has a diagram the editor would parse and its flow nodes may not come from it.
     */
    private static boolean isStale(final Node version)
        throws RepositoryException, IOException
    {
        final String dataPath = BpmnXmlSyncEditor.BPMN_XML_FILE_NAME + "/" + BpmnXmlSyncEditor.JCR_CONTENT_NODE_NAME
            + "/" + BpmnXmlSyncEditor.JCR_DATA_PROPERTY;
        if (!isAuthoritative(version) || !version.hasProperty(dataPath)) {
            return false;
        }
        final Binary data = version.getProperty(dataPath).getBinary();
        try {
            if (data.getSize() == 0) {
                return false;
            }
            // The problems rather than the invalid tag, which reloaded initial content can overwrite. Problems
            // with the diagram itself would come back unchanged from another parse.
            if (blamesTheVocabulary(version)) {
                return true;
            }
            try (InputStream contents = data.getStream()) {
                return !DigestUtils.sha256Hex(contents).equals(parsedHash(version));
            }
        } finally {
            data.dispose();
        }
    }

    private static boolean isAuthoritative(final Node version) throws RepositoryException
    {
        return !version.hasProperty(BpmnXmlSyncEditor.BPMN_AUTHORITATIVE_PROPERTY)
            || version.getProperty(BpmnXmlSyncEditor.BPMN_AUTHORITATIVE_PROPERTY).getBoolean();
    }

    private static boolean blamesTheVocabulary(final Node version) throws RepositoryException
    {
        if (!version.hasProperty(WorkflowVersion.PARSE_PROBLEMS_PROPERTY)) {
            return false;
        }
        final List<String> lines = new ArrayList<>();
        for (final Value line : version.getProperty(WorkflowVersion.PARSE_PROBLEMS_PROPERTY).getValues()) {
            lines.add(line.getString());
        }
        return ParseProblems.blameTheVocabulary(lines);
    }

    private static String parsedHash(final Node version) throws RepositoryException
    {
        return version.hasProperty(BpmnXmlSyncEditor.PARSED_HASH_PROPERTY)
            ? version.getProperty(BpmnXmlSyncEditor.PARSED_HASH_PROPERTY).getString() : null;
    }

    /**
     * Gives each stale version a new revision, and schedules another scan if the editor parsed none of them.
     *
     * @param resolver the service session
     * @param session the same session, as JCR
     * @param stale the paths of the stale versions
     * @throws RepositoryException if a committed version cannot be read back, which ends the scan
     */
    private void requestReparses(final ResourceResolver resolver, final Session session, final List<String> stale)
        throws RepositoryException
    {
        int failed = 0;
        int unparsed = 0;
        for (final String path : stale) {
            try {
                requestReparse(resolver, session, path);
            } catch (final WorkflowFailedException | RepositoryException | PersistenceException e) {
                LOGGER.warn("Failed to have the diagram of WorkflowVersion {} reparsed: {}", path, e.getMessage(), e);
                resolver.revert();
                ++failed;
                continue;
            }
            if (isLeftUnparsed(session, path)) {
                ++unparsed;
            }
        }
        if (!stale.isEmpty()) {
            LOGGER.info("Asked for {} workflow diagrams to be reparsed, {} failed and {} were not parsed",
                stale.size(), failed, unparsed);
        }
        if (unparsed == 0) {
            this.retries = 0;
        } else {
            scheduleRetry(unparsed);
        }
    }

    /**
     * Gives a version a new revision, and clears its hash so that the editor parses it, then commits. A checked-in
     * version is checked out for the commit and back in after it, so it stays read-only, and its history records the
     * flow nodes the parse derived.
     *
     * @param resolver the service session
     * @param session the same session, as JCR
     * @param path the version's path
     * @throws WorkflowFailedException if the revision cannot be stamped, which leaves the change pending
     * @throws RepositoryException if the version cannot be checked out, or its hash cannot be cleared, which leaves the
     *     change pending
     * @throws PersistenceException if the commit fails, which leaves the change pending, or the version cannot be
     *     checked back in
     */
    private static void requestReparse(final ResourceResolver resolver, final Session session, final String path)
        throws WorkflowFailedException, RepositoryException, PersistenceException
    {
        final String checkedOut = VersioningUtils.checkOut(session.getNode(path));
        try {
            EntityRevision.stamp(resolver, List.of(path));
            // The editor skips a diagram whose hash matches its bytes, and the hash of one with problems may match
            session.getNode(path).setProperty(BpmnXmlSyncEditor.PARSED_HASH_PROPERTY, (String) null);
            resolver.commit();
        } finally {
            if (checkedOut != null) {
                // A check-in refuses pending changes, which a failed commit leaves behind
                resolver.revert();
                VersioningUtils.checkIn(resolver, checkedOut);
            }
        }
    }

    /**
     * Whether the editor skipped a version given a new revision. A version deleted since was not skipped.
     */
    private static boolean isLeftUnparsed(final Session session, final String path) throws RepositoryException
    {
        // The editor writes the hash in the commit it parses in, even when the parse fails
        return session.nodeExists(path)
            && !session.getNode(path).hasProperty(BpmnXmlSyncEditor.PARSED_HASH_PROPERTY);
    }

    private void scheduleRetry(final int unparsed)
    {
        if (this.retries == MAX_RETRIES) {
            LOGGER.error("{} workflow diagrams were still not parsed after {} more scans. Is {} in Oak's commit hook?",
                unparsed, MAX_RETRIES, BpmnXmlSyncEditorProvider.class.getSimpleName());
            this.retries = 0;
            return;
        }
        ++this.retries;
        scheduleScan(RETRY_DELAY_MILLIS);
    }

    /**
     * Has a scan run after a delay, in place of any scan already scheduled. Once deactivated, it does nothing.
     */
    private void scheduleScan(final long delayMillis)
    {
        if (this.deactivated) {
            return;
        }
        final ScheduleOptions options = this.scheduler.AT(new Date(System.currentTimeMillis() + delayMillis));
        options.name(SCAN_JOB_NAME);
        options.canRunConcurrently(false);
        this.scheduler.schedule((Runnable) this::scan, options);
    }
}
