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

import java.util.Date;
import java.util.List;

import javax.jcr.RepositoryException;

import org.apache.jackrabbit.oak.spi.commit.EditorProvider;
import org.apache.jackrabbit.oak.spi.state.NodeStore;
import org.apache.sling.api.resource.LoginException;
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
import io.uhndata.iap.errortracking.api.ErrorContext;
import io.uhndata.iap.errortracking.api.ErrorLogger;
import io.uhndata.iap.utils.NodeTypeRegistries;

/**
 * Keeps the flow nodes of authoritative versions true to their diagrams and to the vocabulary. A diagram written while
 * {@link BpmnXmlSyncEditor} was not registered was never parsed. One parsed earlier is out of date once an entry
 * under {@code /WorkflowTypes} that it uses changes, or once a new entry matches one of its elements better. This
 * component decides when to look for such versions, which {@link DiagramReparser} finds and has parsed again.
 *
 * <p>It scans a moment after it activates, which waits for the editor's provider, after the framework has started,
 * and after any change under {@code /WorkflowTypes}. A scan replaces any scan still to come, so a module loading its
 * vocabulary entries one by one causes one scan. No scan runs on the thread that asked for it. A version whose
 * elements would still consult the same entries, unchanged, is left alone.</p>
 *
 * <p>Oak adds the editor to its commit hook when it hears of the provider, which may be after this component
 * activates. A reparse can also lose a race with another change to its version. A version left unparsed is looked for
 * again a little later, a few times.</p>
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

    /** How long a scan waits after what asked for it, so that a burst of requests causes one scan. */
    private static final long SCAN_DELAY_MILLIS = 2_000;

    private static final long RETRY_DELAY_MILLIS = 10_000;

    private static final String SCAN_OPERATION = "scan";

    private static final Logger LOGGER = LoggerFactory.getLogger(BpmnXmlReconciler.class);

    private final DiagramReparser reparser;

    private final Scheduler scheduler;

    private int retries;

    private volatile boolean deactivated;

    /**
     * Schedules a scan, once the editor is there to parse what the scan finds.
     *
     * @param resolverFactory opens the workflow engine's service session
     * @param syncEditor the provider of {@link BpmnXmlSyncEditor}, required only so that this component waits for it
     * @param scheduler runs the scans
     * @param nodeStore Oak's store, where the vocabulary is read as the editor reads it
     * @param nodeTypes gives the node types registered in a state of the store
     * @param context the bundle context, to hear when the framework has started
     */
    @Activate
    @SuppressFBWarnings(value = "EI_EXPOSE_REP2",
        justification = "An OSGi service, shared by design; SpotBugs takes it for mutable state from its method names")
    public BpmnXmlReconciler(@Reference final ResourceResolverFactory resolverFactory,
        @Reference(target = "(component.name=io.uhndata.iap.workflows.internal.BpmnXmlSyncEditorProvider)")
        final EditorProvider syncEditor, @Reference final Scheduler scheduler, @Reference final NodeStore nodeStore,
        @Reference final NodeTypeRegistries nodeTypes, final BundleContext context)
    {
        this.reparser = new DiagramReparser(resolverFactory, nodeStore, nodeTypes);
        this.scheduler = scheduler;
        context.addFrameworkListener(this);
        scheduleScan(SCAN_DELAY_MILLIS);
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
            scheduleScan(SCAN_DELAY_MILLIS);
        }
    }

    @Override
    public void onChange(final List<ResourceChange> changes)
    {
        scheduleScan(SCAN_DELAY_MILLIS);
    }

    /**
     * Has every stale version parsed again, and schedules another scan if any was left unparsed. Once deactivated,
     * it does nothing.
     */
    synchronized void scan()
    {
        if (this.deactivated) {
            return;
        }
        try {
            retryIfLeft(this.reparser.reparseStaleVersions());
        } catch (final LoginException | RepositoryException | RuntimeException e) {
            LOGGER.error("Failed to look for workflow diagrams that need parsing: {}", e.getMessage(), e);
            ErrorLogger.logError(e, ErrorContext.of(BpmnXmlReconciler.class, SCAN_OPERATION));
        }
    }

    private void retryIfLeft(final int unparsed)
    {
        if (unparsed == 0) {
            this.retries = 0;
        } else if (this.retries < MAX_RETRIES) {
            ++this.retries;
            scheduleScan(RETRY_DELAY_MILLIS);
        } else {
            LOGGER.error("{} workflow diagrams were still not parsed after {} more scans. Their commits failed, or {}"
                + " is not in Oak's commit hook", unparsed, MAX_RETRIES,
                BpmnXmlSyncEditorProvider.class.getSimpleName());
            ErrorLogger.logProblem("Workflow diagrams were still not parsed after the last retry",
                ErrorContext.of(BpmnXmlReconciler.class, SCAN_OPERATION).with("unparsed", unparsed));
            this.retries = 0;
        }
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
