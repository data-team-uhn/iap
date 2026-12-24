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
import java.util.function.Consumer;
import java.util.stream.Collectors;

import javax.jcr.Node;
import javax.jcr.RepositoryException;
import javax.jcr.Session;
import javax.jcr.version.VersionIterator;

import org.apache.commons.codec.digest.DigestUtils;
import org.apache.jackrabbit.oak.api.CommitFailedException;
import org.apache.jackrabbit.oak.plugins.memory.MemoryNodeStore;
import org.apache.jackrabbit.oak.spi.commit.CommitInfo;
import org.apache.jackrabbit.oak.spi.commit.EditorProvider;
import org.apache.jackrabbit.oak.spi.commit.EmptyHook;
import org.apache.jackrabbit.oak.spi.state.NodeBuilder;
import org.apache.jackrabbit.oak.spi.state.NodeState;
import org.apache.jackrabbit.oak.spi.state.NodeStore;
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

import io.uhndata.iap.utils.NodeTypeRegistries;
import io.uhndata.iap.utils.testing.TestResolverFactory;
import io.uhndata.iap.workflows.RecordedProblems;
import io.uhndata.iap.workflows.VocabularyEntries;
import io.uhndata.iap.workflows.testing.NodeTypesFixture;
import io.uhndata.iap.workflows.testing.VocabularyFixture;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link BpmnXmlReconciler}: which versions get a new revision, and when. Oak-backed, for the node
 * types and for checking a version in. No editor runs here, so a new revision is all a test sees.
 *
 * <p>The vocabulary is kept in a node store of its own, since the mock repository does not hand out its store.</p>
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

    private static final String FROZEN = "/Workflows/frozen/v1";

    private static final String EDITABLE = "/Workflows/editable/v1";

    private static final String ADD_TAG = "AddTag";

    private static final String SET_STATE = "SetState";

    /** An end event entry that names no node type to store it as. */
    private static final String UNUSABLE = "EndEvent";

    private static final String ELEMENTS = "bpmnXmlElements";

    private static final String VOCABULARY = "bpmnXmlVocabulary";

    /** A version with one task, which the {@code AddTag} entry matches. */
    private static final String TAGGING = "/Workflows/tagging/v1";

    /** A version with one start event, which no entry matches. */
    private static final String UNMATCHED = "/Workflows/unmatched/v1";

    /** A version with one end event, whose only entry names no node type to store it as. */
    private static final String DEFECTIVE = "/Workflows/defective/v1";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    private final List<String> versions = new ArrayList<>();

    private final Scheduler scheduler = Mockito.mock(Scheduler.class);

    private final ScheduleOptions options = Mockito.mock(ScheduleOptions.class);

    private final MemoryNodeStore store = new MemoryNodeStore(VocabularyFixture.repository().getNodeState());

    private Session session;

    @BeforeEach
    void setUp() throws RepositoryException, CommitFailedException
    {
        this.session = this.context.resourceResolver().adaptTo(Session.class);
        final Node root = this.session.getRootNode();
        root.addNode("Workflows", "wf:WorkflowsHomepage");
        root.addNode("SystemWorkflows", "wf:SystemWorkflowsHomepage");
        root.addNode("Elsewhere", "nt:unstructured").setProperty("childNodeType", "x:Other");
        this.session.save();
        entry(ADD_TAG, "bpmn:serviceTask", "iap:addTag", 10);
        changeEntry(ADD_TAG, entry -> VocabularyFixture.parameter(entry, "tag", "text", 1, 1));
        entry(SET_STATE, "bpmn:serviceTask", "iap:setState", 10);
        entry(UNUSABLE, "bpmn:endEvent", null, 0);
        changeEntry(UNUSABLE, entry -> entry.setProperty("jcrNodeType", ""));
        this.context.registerService(NodeStore.class, this.store);
        this.context.registerService(NodeTypeRegistries.class, NodeTypesFixture.registries());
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

        activateAndScan();

        assertEquals(Set.of("/Workflows/stale/v1", "/Workflows/unparsed/v1", "/Workflows/group/nested/v1",
            "/SystemWorkflows/system/v1"), revised());
    }

    @Test
    void leavesTheScanToTheSchedulerOnActivation() throws Exception
    {
        version("/Workflows/waiting/v1", DIAGRAM, null);
        this.session.save();

        activate();
        assertEquals(Set.of(), revised());

        scheduledScan().run();
        assertEquals(Set.of("/Workflows/waiting/v1"), revised());
    }

    @Test
    void reparsesACheckedInVersion() throws Exception
    {
        checkedIn(version(FROZEN, DIAGRAM, null));

        activateAndScan();

        assertEquals(Set.of(FROZEN), revised());
    }

    @Test
    void checksACheckedInVersionBackInOnceReparsed() throws Exception
    {
        checkedIn(version(FROZEN, DIAGRAM, null));

        activateAndScan();

        assertFalse(this.session.getWorkspace().getVersionManager().isCheckedOut(FROZEN));
        // The root version, the check-in that froze it, and the one recording its reparse
        assertEquals(3, historyLength(FROZEN));
    }

    @Test
    void leavesACheckedOutVersionCheckedOutOnceReparsed() throws Exception
    {
        version(EDITABLE, DIAGRAM, null);
        this.session.save();

        activateAndScan();

        assertTrue(this.session.getWorkspace().getVersionManager().isCheckedOut(EDITABLE));
    }

    @Test
    void reparsesAVersionThatDoesNotSayWhatItsParseRead() throws Exception
    {
        version("/Workflows/noElements/v1", DIAGRAM, CURRENT).setProperty(ELEMENTS, (String[]) null);
        version("/Workflows/noVocabulary/v1", DIAGRAM, CURRENT).setProperty(VOCABULARY, (String[]) null);
        version("/Workflows/otherFormat/v1", DIAGRAM, CURRENT).setProperty(ELEMENTS, new String[] { "serviceTask" });
        this.session.save();

        activateAndScan();

        assertEquals(Set.of("/Workflows/noElements/v1", "/Workflows/noVocabulary/v1", "/Workflows/otherFormat/v1"),
            revised());
    }

    @Test
    void asksAgainForAVersionTheEditorDidNotReparse() throws Exception
    {
        version("/Workflows/asked/v1", DIAGRAM, CURRENT).setProperty(HASH, (String) null);
        this.session.save();

        activateAndScan();

        assertEquals(Set.of("/Workflows/asked/v1"), revised());
    }

    @Test
    void leavesAVersionAloneWhenAnEntryItDoesNotUseChanges() throws Exception
    {
        assertReparsedAfter(Set.of(), () -> describe(SET_STATE));
    }

    @Test
    void reparsesTheVersionsThatUseAChangedEntry() throws Exception
    {
        assertReparsedAfter(Set.of(TAGGING), () -> describe(ADD_TAG));
    }

    @Test
    void dropsTheHashOfAVersionWhoseEntryChanged() throws Exception
    {
        assertReparsedAfter(Set.of(TAGGING), () -> describe(ADD_TAG));

        assertNull(hashOf(TAGGING));
        assertEquals(CURRENT, hashOf(UNMATCHED));
    }

    @Test
    void reparsesTheVersionsThatUseAnEntryWithAChangedParameter() throws Exception
    {
        assertReparsedAfter(Set.of(TAGGING),
            () -> changeEntry(ADD_TAG, entry -> entry.child("tag").setProperty("minValues", 0L)));
    }

    @Test
    void leavesTheVersionsThatUseAnEntryAloneWhenOnlyItsStampsChange() throws Exception
    {
        assertReparsedAfter(Set.of(),
            () -> changeEntry(ADD_TAG, entry -> entry.setProperty("jcr:lastModified", "2026-12-24T10:00:00.000Z")));
    }

    /** Oak refuses to remove an entry that a flow node refers to, so only one that no element used can go. */
    @Test
    void reparsesAVersionWhosePassedOverEntryIsRemoved() throws Exception
    {
        assertReparsedAfter(Set.of(DEFECTIVE), () -> changeVocabulary(
            root -> root.child(VocabularyFixture.WORKFLOW_TYPES).getChildNode(UNUSABLE).remove()));
    }

    @Test
    void reparsesAVersionWhoseElementANewEntryMatchesBetter() throws Exception
    {
        assertReparsedAfter(Set.of(TAGGING), () -> entry("AddTagBetter", "bpmn:serviceTask", "iap:addTag", 20));
    }

    @Test
    void leavesAVersionAloneWhenANewEntryMatchesItsElementWorse() throws Exception
    {
        assertReparsedAfter(Set.of(), () -> entry("ServiceTask", "bpmn:serviceTask", null, 0));
    }

    @Test
    void reparsesAVersionWhoseMissingEntryArrives() throws Exception
    {
        assertReparsedAfter(Set.of(UNMATCHED), () -> entry("Timer", "bpmn:startEvent", null, 0));
    }

    @Test
    void reparsesAVersionWhoseDefectiveEntryIsFixed() throws Exception
    {
        assertReparsedAfter(Set.of(DEFECTIVE),
            () -> changeEntry(UNUSABLE, entry -> entry.setProperty("jcrNodeType", "wf:EndEvent")));
    }

    @Test
    void doesNotRetryAVersionInvalidThroughItsDiagram() throws Exception
    {
        version("/Workflows/invalid/v1", DIAGRAM, CURRENT).setProperty("parseProblems",
            new String[] { "the process could not be read (Workflows/invalid/v1)" });

        assertReparsedAfter(Set.of(), () -> describe(SET_STATE));
    }

    @Test
    void scansShortlyAfterTheVocabularyChanges() throws Exception
    {
        final BpmnXmlReconciler reconciler = activate();
        version("/Workflows/late/v1", DIAGRAM, null);
        this.session.save();

        reconciler.onChange(List.of());
        assertEquals(Set.of(), revised());
        Mockito.verify(this.options, Mockito.times(2)).name(BpmnXmlReconciler.SCAN_JOB_NAME);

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

        try (RecordedProblems problems = new RecordedProblems()) {
            activateAndScan();

            assertEquals(List.of("/Workflows/unreadable/v1"), problems.subjects());
        }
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

        activateAndScan();

        assertEquals(Set.of("/Workflows/unparsed/v1"), revised());
    }

    @Test
    void scansAgainLaterWhenTheEditorDidNotParse() throws Exception
    {
        version("/Workflows/unparsed/v1", DIAGRAM, null);
        this.session.save();
        activateAndScan();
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

        activateAndScan();

        assertEquals(Set.of("/Workflows/unparsed/v1"), revised());
        assertScansScheduled(1);
    }

    @Test
    void givesUpAfterTheLastRetry() throws Exception
    {
        version("/Workflows/unparsed/v1", DIAGRAM, null);
        this.session.save();
        activateAndScan();

        try (RecordedProblems problems = new RecordedProblems()) {
            for (int retry = 1; retry <= BpmnXmlReconciler.MAX_RETRIES; ++retry) {
                scheduledScan().run();
            }

            assertEquals(List.of("Workflow diagrams were still not parsed after the last retry"), problems.names());
        }
        assertScansScheduled(1 + BpmnXmlReconciler.MAX_RETRIES);
    }

    @Test
    void scansAgainOnceTheFrameworkHasStarted() throws Exception
    {
        final BpmnXmlReconciler reconciler = activate();
        version("/Workflows/late/v1", DIAGRAM, null);
        this.session.save();
        final BundleContext bundle = this.context.bundleContext();

        reconciler.frameworkEvent(new FrameworkEvent(FrameworkEvent.PACKAGES_REFRESHED, bundle.getBundle(), null));
        assertScansScheduled(1);

        reconciler.frameworkEvent(new FrameworkEvent(FrameworkEvent.STARTED, bundle.getBundle(), null));
        assertScansScheduled(2);
        assertEquals(Set.of(), revised());

        scheduledScan().run();
        assertEquals(Set.of("/Workflows/late/v1"), revised());
    }

    @Test
    void listensForTheFrameworkWhileActive()
    {
        final BundleContext bundle = Mockito.mock(BundleContext.class);

        final BpmnXmlReconciler reconciler = new BpmnXmlReconciler(TestResolverFactory.withoutServiceUser(),
            Mockito.mock(EditorProvider.class), this.scheduler, this.store, NodeTypesFixture.registries(), bundle);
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
        final BpmnXmlReconciler reconciler = activateAndScan();
        final Runnable retry = scheduledScan();
        reconciler.deactivate(this.context.bundleContext());
        version("/Workflows/late/v1", DIAGRAM, null);
        this.session.save();

        retry.run();
        reconciler.onChange(List.of());

        assertEquals(Set.of("/Workflows/unparsed/v1"), revised());
        assertScansScheduled(2);
    }

    @Test
    void doesNotLookAgainForAVersionDeletedAsItWasReparsed() throws Exception
    {
        version("/Workflows/unparsed/v1", DIAGRAM, null);
        this.session.save();
        this.context.registerService(ResourceResolverFactory.class,
            TestResolverFactory.answeredBy(login -> new DeletingOnCommit(this.context.resourceResolver())),
            Constants.SERVICE_RANKING, Integer.MAX_VALUE);

        activateAndScan();

        assertFalse(this.session.nodeExists("/Workflows/unparsed/v1"));
        assertScansScheduled(1);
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

        activateAndScan();

        assertEquals(Set.of("/Workflows/second/v1"), revised());
        assertEquals(STALE,
            this.context.resourceResolver().getResource("/Workflows/first/v1").getValueMap().get(HASH));
    }

    @Test
    void retriesAndRecordsAVersionWhoseCommitFailed() throws Exception
    {
        version("/Workflows/refused/v1", DIAGRAM, STALE);
        this.session.save();
        this.context.registerService(ResourceResolverFactory.class,
            TestResolverFactory.answeredBy(login -> new RefusingFirstCommit(this.context.resourceResolver())),
            Constants.SERVICE_RANKING, Integer.MAX_VALUE);

        try (RecordedProblems problems = new RecordedProblems()) {
            activateAndScan();

            assertEquals(List.of("/Workflows/refused/v1"), problems.subjects());
        }
        assertScansScheduled(2);
    }

    @Test
    void checksACheckedInVersionBackInWhenItsCommitFails() throws Exception
    {
        checkedIn(version(FROZEN, DIAGRAM, STALE));
        this.context.registerService(ResourceResolverFactory.class,
            TestResolverFactory.answeredBy(login -> new RefusingFirstCommit(this.context.resourceResolver())),
            Constants.SERVICE_RANKING, Integer.MAX_VALUE);

        activateAndScan();

        assertFalse(this.session.getWorkspace().getVersionManager().isCheckedOut(FROZEN));
    }

    @Test
    void survivesAMissingServiceUser() throws Exception
    {
        version("/Workflows/unparsed/v1", DIAGRAM, null);
        this.session.save();
        this.context.registerService(ResourceResolverFactory.class, TestResolverFactory.withoutServiceUser(),
            Constants.SERVICE_RANKING, Integer.MAX_VALUE);

        try (RecordedProblems problems = new RecordedProblems()) {
            activateAndScan();

            assertEquals(1, problems.names().size());
        }
        assertEquals(Set.of(), revised());
    }

    /** A change to the vocabulary. */
    @FunctionalInterface
    private interface VocabularyChange
    {
        void apply() throws CommitFailedException;
    }

    /**
     * Checks which versions a vocabulary change has reparsed, out of one per case and any the test added.
     *
     * @param expected the paths of the versions reparsed
     * @param change what happens to the vocabulary once the reconciler is active
     */
    private void assertReparsedAfter(final Set<String> expected, final VocabularyChange change)
        throws RepositoryException, CommitFailedException
    {
        parsed(TAGGING, "serviceTask|child:|ext:addTag|handler:");
        parsed(UNMATCHED, "startEvent|child:|ext:|handler:");
        parsed(DEFECTIVE, "endEvent|child:|ext:|handler:");
        this.session.save();
        final BpmnXmlReconciler reconciler = activateAndScan();
        assertEquals(Set.of(), revised());

        change.apply();
        reconciler.onChange(List.of());
        scheduledScan().run();

        assertEquals(expected, revised());
    }

    /** Creates a version whose last parse matched one element against the vocabulary as it is now. */
    private void parsed(final String path, final String element) throws RepositoryException
    {
        final NodeState root = this.store.getRoot();
        final Node version = version(path, DIAGRAM, CURRENT);
        version.setProperty(ELEMENTS, new String[] { element });
        version.setProperty(VOCABULARY, new VocabularyEntries(root, NodeTypesFixture.nodeTypesOf(root))
            .consultedFor(List.of(element)).toArray(String[]::new));
    }

    private void entry(final String name, final String xmlElement, final String extensionElement, final long priority)
        throws CommitFailedException
    {
        changeVocabulary(root -> {
            final NodeBuilder entry =
                VocabularyFixture.entry(root, name, xmlElement, VocabularyFixture.ACTIVITY, priority);
            if (extensionElement != null) {
                entry.setProperty("xmlExtensionElement", extensionElement);
            }
        });
    }

    private void changeEntry(final String name, final Consumer<NodeBuilder> change) throws CommitFailedException
    {
        changeVocabulary(root -> change.accept(root.child(VocabularyFixture.WORKFLOW_TYPES).child(name)));
    }

    private void describe(final String name) throws CommitFailedException
    {
        changeEntry(name, entry -> entry.setProperty("description", "Said better"));
    }

    private void changeVocabulary(final Consumer<NodeBuilder> change) throws CommitFailedException
    {
        final NodeBuilder root = this.store.getRoot().builder();
        change.accept(root);
        this.store.merge(root, EmptyHook.INSTANCE, CommitInfo.EMPTY);
    }

    private String hashOf(final String path)
    {
        return this.context.resourceResolver().getResource(path).getValueMap().get(HASH, String.class);
    }

    /** Registers the reconciler once the editor's provider is there, as the framework would. */
    private BpmnXmlReconciler activate()
    {
        this.context.registerService(EditorProvider.class, Mockito.mock(EditorProvider.class), "component.name",
            PROVIDER);
        return this.context.registerInjectActivateService(BpmnXmlReconciler.class);
    }

    /** Activates the reconciler, and runs the scan it schedules. */
    private BpmnXmlReconciler activateAndScan()
    {
        final BpmnXmlReconciler reconciler = activate();
        scheduledScan().run();
        return reconciler;
    }

    private void assertScansScheduled(final int count)
    {
        Mockito.verify(this.scheduler, Mockito.times(count)).schedule(Mockito.any(), Mockito.any());
    }

    /**
     * Creates a version whose diagram has no elements to match, and the definition and folders above it.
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
            version.setProperty(ELEMENTS, new String[0]);
            version.setProperty(VOCABULARY, new String[0]);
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
                adaptTo(Session.class).getNode("/Workflows/unparsed/v1").setProperty(ELEMENTS, new String[0]);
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
