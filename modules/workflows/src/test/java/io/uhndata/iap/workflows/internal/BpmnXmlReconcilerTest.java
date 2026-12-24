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

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import javax.jcr.Node;
import javax.jcr.RepositoryException;
import javax.jcr.Session;
import javax.jcr.version.VersionIterator;

import org.apache.commons.codec.digest.DigestUtils;
import org.apache.jackrabbit.oak.spi.commit.EditorProvider;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ResourceResolverFactory;
import org.apache.sling.api.wrappers.ResourceResolverWrapper;
import org.apache.sling.commons.scheduler.ScheduleOptions;
import org.apache.sling.commons.scheduler.Scheduler;
import org.apache.sling.testing.mock.osgi.ReferenceViolationException;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
import org.osgi.framework.BundleContext;
import org.osgi.framework.Constants;
import org.osgi.framework.FrameworkEvent;

import io.uhndata.iap.utils.testing.TestResolverFactory;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link BpmnXmlReconciler}: which versions get a new revision, and when. Oak-backed, for the node
 * types and for checking a version in. No editor runs here, so a new revision is all a test sees.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class BpmnXmlReconcilerTest
{
    private static final String DIAGRAM = "<bpmn:definitions id=\"one\"/>";

    private static final String CURRENT = DigestUtils.sha256Hex(DIAGRAM);

    private static final String STALE = DigestUtils.sha256Hex("<bpmn:definitions id=\"old\"/>");

    private static final String PROVIDER = BpmnXmlSyncEditorProvider.class.getName();

    private static final String HASH = "bpmnXmlParsedHash";

    private static final String INVALID = "invalid";

    private static final String FROZEN = "/Workflows/frozen/v1";

    private static final String EDITABLE = "/Workflows/editable/v1";

    private static final String TAGS = "tags";

    private static final String PROBLEMS = "parseProblems";

    private static final String VOCABULARY_PROBLEM =
        "no FlowNodeType configured for a BPMN element (task1, bpmnElement=serviceTask)."
            + " Please contact an administrator";

    private static final String UNREADABLE_PROBLEM = "the process could not be read (exception=SAXParseException)";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    private final List<String> versions = new ArrayList<>();

    private final Scheduler scheduler = Mockito.mock(Scheduler.class);

    private final ScheduleOptions options = Mockito.mock(ScheduleOptions.class);

    private Session session;

    @BeforeEach
    void setUp() throws RepositoryException
    {
        this.session = this.context.resourceResolver().adaptTo(Session.class);
        final Node root = this.session.getRootNode();
        root.addNode("Workflows", "wf:WorkflowsHomepage");
        root.addNode("SystemWorkflows", "wf:SystemWorkflowsHomepage");
        root.addNode("Elsewhere", "nt:unstructured").setProperty("childNodeType", "x:Other");
        this.session.save();
        this.context.registerService(ResourceResolverFactory.class,
            TestResolverFactory.serving(this.context.resourceResolver()), Constants.SERVICE_RANKING,
            Integer.MAX_VALUE - 1);
        Mockito.when(this.scheduler.AT(Mockito.any())).thenReturn(this.options);
        this.context.registerService(Scheduler.class, this.scheduler);
    }

    @Test
    void reparsesTheAuthoritativeDiagramsWhoseHashIsStaleOrMissingOnActivation() throws Exception
    {
        version("/Workflows/stale/v1", DIAGRAM, STALE);
        version("/Workflows/unparsed/v1", DIAGRAM, null);
        version("/Workflows/parsed/v1", DIAGRAM, CURRENT);
        version("/Workflows/group/nested/v1", DIAGRAM, null);
        version("/SystemWorkflows/system/v1", DIAGRAM, null);
        version("/Workflows/undrawn/v1", null, null);
        version("/Workflows/empty/v1", "", null);
        version("/Workflows/handWritten/v1", DIAGRAM, null).setProperty(BpmnXmlSyncEditor.BPMN_AUTHORITATIVE_PROPERTY,
            false);
        version("/Elsewhere/stray/v1", DIAGRAM, null);
        this.session.save();

        activate();

        assertEquals(Set.of("/Workflows/stale/v1", "/Workflows/unparsed/v1", "/Workflows/group/nested/v1",
            "/SystemWorkflows/system/v1"), revised());
    }

    @Test
    void reparsesACheckedInVersion() throws Exception
    {
        checkedIn(version(FROZEN, DIAGRAM, null));

        activate();

        assertEquals(Set.of(FROZEN), revised());
    }

    @Test
    void checksACheckedInVersionBackInOnceReparsed() throws Exception
    {
        checkedIn(version(FROZEN, DIAGRAM, null));

        activate();

        assertFalse(this.session.getWorkspace().getVersionManager().isCheckedOut(FROZEN));
        // The root version, the check-in that froze it, and the one recording its reparse
        assertEquals(3, historyLength(FROZEN));
    }

    @Test
    void leavesACheckedOutVersionCheckedOutOnceReparsed() throws Exception
    {
        version(EDITABLE, DIAGRAM, null);
        this.session.save();

        activate();

        assertTrue(this.session.getWorkspace().getVersionManager().isCheckedOut(EDITABLE));
    }

    @Test
    void retriesTheVersionsWhoseProblemsBlameTheVocabulary() throws Exception
    {
        version("/Workflows/invalid/v1", DIAGRAM, CURRENT).setProperty(TAGS, new String[] { "active", INVALID });
        withProblem(version("/Workflows/invalid/v1"), VOCABULARY_PROBLEM);
        // Reloaded initial content replaced its tags
        withProblem(version("/SystemWorkflows/retagged/v1", DIAGRAM, CURRENT), VOCABULARY_PROBLEM).setProperty(TAGS,
            new String[] { "active" });
        withProblem(version("/Workflows/malformed/v1", DIAGRAM, CURRENT), UNREADABLE_PROBLEM).setProperty(TAGS,
            INVALID);
        version("/Workflows/taggedOnly/v1", DIAGRAM, CURRENT).setProperty(TAGS, INVALID);
        version("/Workflows/active/v1", DIAGRAM, CURRENT).setProperty(TAGS, new String[] { "active" });
        this.session.save();

        activate();

        assertEquals(Set.of("/Workflows/invalid/v1", "/SystemWorkflows/retagged/v1"), revised());
        assertNull(this.context.resourceResolver().getResource("/Workflows/invalid/v1").getValueMap().get(HASH));
        assertEquals(CURRENT,
            this.context.resourceResolver().getResource("/Workflows/active/v1").getValueMap().get(HASH));
    }

    @Test
    void scansShortlyAfterTheVocabularyChanges() throws Exception
    {
        final BpmnXmlReconciler reconciler = activate();
        version("/Workflows/late/v1", DIAGRAM, null);
        this.session.save();

        reconciler.onChange(List.of());
        assertEquals(Set.of(), revised());
        Mockito.verify(this.options).name(BpmnXmlReconciler.SCAN_JOB_NAME);

        scheduledScan().run();
        assertEquals(Set.of("/Workflows/late/v1"), revised());
    }

    @Test
    void skipsAVersionItCannotReadAndScansTheRest() throws Exception
    {
        // Under nt:unstructured, jcr:data can hold several values, and no binary can be read from it
        version("/Workflows/unreadable/v1", null, null).addNode(BpmnXmlSyncEditor.BPMN_XML_FILE_NAME, "nt:file")
            .addNode(BpmnXmlSyncEditor.JCR_CONTENT_NODE_NAME, "nt:unstructured")
            .setProperty(BpmnXmlSyncEditor.JCR_DATA_PROPERTY, new String[] { "one", "two" });
        version("/Workflows/unparsed/v1", DIAGRAM, null);
        this.session.save();

        activate();

        assertEquals(Set.of("/Workflows/unparsed/v1"), revised());
    }

    @Test
    void skipsARootNodeItCannotReadAndScansTheRest() throws Exception
    {
        // Several values, so no single childNodeType can be read from it
        this.session.getRootNode().addNode("Ambiguous", "nt:unstructured").setProperty("childNodeType",
            new String[] { "wf:WorkflowDefinition", "x:Other" });
        version("/Workflows/unparsed/v1", DIAGRAM, null);
        this.session.save();

        activate();

        assertEquals(Set.of("/Workflows/unparsed/v1"), revised());
    }

    @Test
    void scansAgainLaterWhenTheEditorDidNotParse() throws Exception
    {
        version("/Workflows/unparsed/v1", DIAGRAM, null);
        this.session.save();
        activate();
        version("/Workflows/late/v1", DIAGRAM, null);
        this.session.save();

        scheduledScan().run();

        assertEquals(Set.of("/Workflows/unparsed/v1", "/Workflows/late/v1"), revised());
        Mockito.verify(this.options, Mockito.atLeastOnce()).name(BpmnXmlReconciler.SCAN_JOB_NAME);
    }

    @Test
    void schedulesNothingWhenTheEditorParsedEveryDiagram() throws Exception
    {
        version("/Workflows/unparsed/v1", DIAGRAM, null);
        this.session.save();
        this.context.registerService(ResourceResolverFactory.class,
            TestResolverFactory.answeredBy(login -> new ParsingOnCommit(this.context.resourceResolver())),
            Constants.SERVICE_RANKING, Integer.MAX_VALUE);

        activate();

        assertEquals(Set.of("/Workflows/unparsed/v1"), revised());
        Mockito.verify(this.scheduler, Mockito.never()).schedule(Mockito.any(), Mockito.any());
    }

    @Test
    void givesUpAfterTheLastRetry() throws Exception
    {
        version("/Workflows/unparsed/v1", DIAGRAM, null);
        this.session.save();
        activate();

        for (int retry = 1; retry <= BpmnXmlReconciler.MAX_RETRIES; ++retry) {
            scheduledScan().run();
        }

        Mockito.verify(this.scheduler, Mockito.times(BpmnXmlReconciler.MAX_RETRIES)).schedule(Mockito.any(),
            Mockito.any());
    }

    @Test
    void scansAgainOnceTheFrameworkHasStarted() throws Exception
    {
        final BpmnXmlReconciler reconciler = activate();
        version("/Workflows/late/v1", DIAGRAM, null);
        this.session.save();
        final BundleContext bundle = this.context.bundleContext();

        reconciler.frameworkEvent(new FrameworkEvent(FrameworkEvent.PACKAGES_REFRESHED, bundle.getBundle(), null));
        assertEquals(Set.of(), revised());

        reconciler.frameworkEvent(new FrameworkEvent(FrameworkEvent.STARTED, bundle.getBundle(), null));
        assertEquals(Set.of("/Workflows/late/v1"), revised());
    }

    @Test
    void listensForTheFrameworkWhileActive()
    {
        final BundleContext bundle = Mockito.mock(BundleContext.class);

        final BpmnXmlReconciler reconciler = new BpmnXmlReconciler(TestResolverFactory.withoutServiceUser(),
            Mockito.mock(EditorProvider.class), this.scheduler, bundle);
        reconciler.deactivate(bundle);

        Mockito.verify(bundle).addFrameworkListener(reconciler);
        Mockito.verify(bundle).removeFrameworkListener(reconciler);
        Mockito.verify(this.scheduler).unschedule(BpmnXmlReconciler.SCAN_JOB_NAME);
    }

    @Test
    void doesNothingOnceDeactivated() throws Exception
    {
        version("/Workflows/unparsed/v1", DIAGRAM, null);
        this.session.save();
        final BpmnXmlReconciler reconciler = activate();
        final Runnable retry = scheduledScan();
        reconciler.deactivate(this.context.bundleContext());
        version("/Workflows/late/v1", DIAGRAM, null);
        this.session.save();

        retry.run();
        reconciler.onChange(List.of());

        assertEquals(Set.of("/Workflows/unparsed/v1"), revised());
        Mockito.verify(this.scheduler).schedule(Mockito.any(), Mockito.any());
    }

    @Test
    void doesNotLookAgainForAVersionDeletedAsItWasReparsed() throws Exception
    {
        version("/Workflows/unparsed/v1", DIAGRAM, null);
        this.session.save();
        this.context.registerService(ResourceResolverFactory.class,
            TestResolverFactory.answeredBy(login -> new DeletingOnCommit(this.context.resourceResolver())),
            Constants.SERVICE_RANKING, Integer.MAX_VALUE);

        activate();

        assertFalse(this.session.nodeExists("/Workflows/unparsed/v1"));
        Mockito.verify(this.scheduler, Mockito.never()).schedule(Mockito.any(), Mockito.any());
    }

    @Test
    void waitsForTheSyncEditor() throws Exception
    {
        version("/Workflows/unparsed/v1", DIAGRAM, null);
        this.session.save();
        this.context.registerService(EditorProvider.class, Mockito.mock(EditorProvider.class));

        assertThrows(ReferenceViolationException.class,
            () -> this.context.registerInjectActivateService(BpmnXmlReconciler.class));
        assertEquals(Set.of(), revised());
    }

    @Test
    void aFailedCommitDoesNotStopTheVersionsAfterIt() throws Exception
    {
        version("/Workflows/first/v1", DIAGRAM, STALE);
        version("/Workflows/second/v1", DIAGRAM, STALE);
        this.session.save();
        this.context.registerService(ResourceResolverFactory.class,
            TestResolverFactory.answeredBy(login -> new RefusingFirstCommit(this.context.resourceResolver())),
            Constants.SERVICE_RANKING, Integer.MAX_VALUE);

        activate();

        assertEquals(Set.of("/Workflows/second/v1"), revised());
        assertEquals(STALE,
            this.context.resourceResolver().getResource("/Workflows/first/v1").getValueMap().get(HASH));
    }

    @Test
    void checksACheckedInVersionBackInWhenItsCommitFails() throws Exception
    {
        checkedIn(version(FROZEN, DIAGRAM, STALE));
        this.context.registerService(ResourceResolverFactory.class,
            TestResolverFactory.answeredBy(login -> new RefusingFirstCommit(this.context.resourceResolver())),
            Constants.SERVICE_RANKING, Integer.MAX_VALUE);

        activate();

        assertFalse(this.session.getWorkspace().getVersionManager().isCheckedOut(FROZEN));
    }

    @Test
    void survivesAMissingServiceUser() throws Exception
    {
        version("/Workflows/unparsed/v1", DIAGRAM, null);
        this.session.save();
        this.context.registerService(ResourceResolverFactory.class, TestResolverFactory.withoutServiceUser(),
            Constants.SERVICE_RANKING, Integer.MAX_VALUE);

        assertNotNull(activate());
        assertEquals(Set.of(), revised());
    }

    /** Registers the reconciler once the editor's provider is there, as the framework would. */
    private BpmnXmlReconciler activate()
    {
        this.context.registerService(EditorProvider.class, Mockito.mock(EditorProvider.class), "component.name",
            PROVIDER);
        return this.context.registerInjectActivateService(BpmnXmlReconciler.class);
    }

    /**
     * Creates a version, and the definition and folders above it.
     *
     * @param path where, the last two segments naming the definition and the version
     * @param diagram the bytes of its {@code bpmn.xml}; {@code null} for none
     * @param hash its parsed hash; {@code null} for none
     */
    private Node version(final String path, final String diagram, final String hash) throws RepositoryException
    {
        final String definitionPath = path.substring(0, path.lastIndexOf('/'));
        final String folder = definitionPath.substring(0, definitionPath.lastIndexOf('/'));
        final Node definition =
            folder(folder).addNode(definitionPath.substring(folder.length() + 1), "wf:WorkflowDefinition");
        definition.setProperty("title", "A workflow");
        final Node version = definition.addNode(path.substring(definitionPath.length() + 1), "wf:WorkflowVersion");
        version.setProperty("version", "1.0");
        if (diagram != null) {
            version.addNode(BpmnXmlSyncEditor.BPMN_XML_FILE_NAME, "nt:file")
                .addNode(BpmnXmlSyncEditor.JCR_CONTENT_NODE_NAME, "nt:resource")
                .setProperty(BpmnXmlSyncEditor.JCR_DATA_PROPERTY, this.session.getValueFactory().createBinary(
                    new ByteArrayInputStream(diagram.getBytes(StandardCharsets.UTF_8))));
        }
        if (hash != null) {
            version.setProperty(HASH, hash);
        }
        this.versions.add(path);
        return version;
    }

    private void checkedIn(final Node version) throws RepositoryException
    {
        this.session.save();
        this.session.getWorkspace().getVersionManager().checkin(version.getPath());
    }

    private long historyLength(final String path) throws RepositoryException
    {
        final VersionIterator all = this.session.getWorkspace().getVersionManager().getVersionHistory(path)
            .getAllVersions();
        long length = 0;
        while (all.hasNext()) {
            all.nextVersion();
            ++length;
        }
        return length;
    }

    private Node version(final String path) throws RepositoryException
    {
        return this.session.getNode(path);
    }

    private static Node withProblem(final Node version, final String problem) throws RepositoryException
    {
        version.setProperty(PROBLEMS, new String[] { problem });
        return version;
    }

    /** The scan most recently scheduled. */
    private Runnable scheduledScan()
    {
        final ArgumentCaptor<Runnable> scan = ArgumentCaptor.forClass(Runnable.class);
        Mockito.verify(this.scheduler, Mockito.atLeastOnce()).schedule(scan.capture(), Mockito.eq(this.options));
        return scan.getValue();
    }

    private Node folder(final String path) throws RepositoryException
    {
        Node node = this.session.getRootNode();
        for (final String name : path.substring(1).split("/")) {
            node = node.hasNode(name) ? node.getNode(name) : node.addNode(name, "nt:unstructured");
        }
        return node;
    }

    private Set<String> revised()
    {
        final ResourceResolver resolver = this.context.resourceResolver();
        return this.versions.stream()
            .filter(path -> resolver.getResource(path).getValueMap().get("revision") != null)
            .collect(Collectors.toSet());
    }

    /** The service session, parsing /Workflows/unparsed/v1 on commit as the editor would. */
    private static final class ParsingOnCommit extends ResourceResolverWrapper
    {
        ParsingOnCommit(final ResourceResolver resolver)
        {
            super(resolver);
        }

        @Override
        public void commit() throws PersistenceException
        {
            try {
                adaptTo(Session.class).getNode("/Workflows/unparsed/v1").setProperty(HASH, CURRENT);
            } catch (final RepositoryException e) {
                throw new PersistenceException("Unreadable", e);
            }
            super.commit();
        }

        @Override
        public void close()
        {
            // The test context owns this resolver
        }
    }

    /** The service session, deleting /Workflows/unparsed/v1 on commit as someone else might meanwhile. */
    private static final class DeletingOnCommit extends ResourceResolverWrapper
    {
        DeletingOnCommit(final ResourceResolver resolver)
        {
            super(resolver);
        }

        @Override
        public void commit() throws PersistenceException
        {
            try {
                adaptTo(Session.class).getNode("/Workflows/unparsed/v1").remove();
            } catch (final RepositoryException e) {
                throw new PersistenceException("Unreadable", e);
            }
            super.commit();
        }

        @Override
        public void close()
        {
            // The test context owns this resolver
        }
    }

    /** The service session, refusing its first commit and leaving the test's resolver open. */
    private static final class RefusingFirstCommit extends ResourceResolverWrapper
    {
        private boolean refused;

        RefusingFirstCommit(final ResourceResolver resolver)
        {
            super(resolver);
        }

        @Override
        public void commit() throws PersistenceException
        {
            if (!this.refused) {
                this.refused = true;
                throw new PersistenceException("Refused");
            }
            super.commit();
        }

        @Override
        public void close()
        {
            // The test context owns this resolver
        }
    }
}
