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
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.StreamSupport;

import javax.xml.parsers.ParserConfigurationException;

import org.apache.commons.codec.digest.DigestUtils;
import org.apache.jackrabbit.oak.api.Blob;
import org.apache.jackrabbit.oak.api.PropertyState;
import org.apache.jackrabbit.oak.api.Type;
import org.apache.jackrabbit.oak.spi.commit.DefaultEditor;
import org.apache.jackrabbit.oak.spi.commit.Editor;
import org.apache.jackrabbit.oak.spi.state.NodeBuilder;
import org.apache.jackrabbit.oak.spi.state.NodeState;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.xml.sax.SAXException;

import io.uhndata.iap.entities.models.Entity;
import io.uhndata.iap.errortracking.api.ErrorContext;
import io.uhndata.iap.errortracking.api.ErrorLogger;
import io.uhndata.iap.tags.api.TagManager;
import io.uhndata.iap.tags.spi.TagProcessor;
import io.uhndata.iap.utils.NodeTypeRegistries;
import io.uhndata.iap.utils.NodeTypeRegistry;
import io.uhndata.iap.workflows.ParseResult;
import io.uhndata.iap.workflows.WorkflowDefinitionUtils;
import io.uhndata.iap.workflows.models.WorkflowVersion;

/**
 * A commit editor that keeps a {@code wf:WorkflowVersion}'s {@code wf:FlowNode}/{@code wf:SequenceFlow} children in
 * sync with its {@code bpmn.xml} file, so that saving a diagram is all it takes to update the graph the engine runs.
 *
 * <p>The expected behavior is for the BPMN file to be the source of truth: edit the workflow in an editor, export it
 * as a BPMN XML file and save it in the JCR repository, and then automatically parse it into the JCR nodes that store
 * the workflow. But it is possible to author the nodes directly, making the XML optional, in which case the
 * {@code bpmnAuthoritative} property needs to be set to {@code false}.</p>
 *
 * <p>
 * Deriving the children inside the same commit, rather than from a listener reacting to it afterwards, is what makes
 * the two impossible to observe out of step: no reader ever sees a version whose {@code bpmn.xml} and flow nodes
 * disagree, and no second session has to be opened to write them.
 * </p>
 *
 * <p>
 * {@code wf:WorkflowVersion} extends {@code data:Entity}, which is {@code mix:versionable}, and neither the
 * {@code bpmn.xml} nor the {@code wf:FlowNode} child item definitions override the default on-parent-version
 * behavior in {@code workflowDefinitions.cnd}. Oak's version enforcement runs as its own commit hook, ahead of the
 * hook this editor is composed into, so it has already accepted the {@code bpmn.xml} change by the time this editor
 * runs — meaning the commit is, by construction, happening while the node is checked out. This editor can therefore
 * add/replace the derived children directly on the same {@link NodeBuilder}, in the same commit, without ever
 * calling checkout/checkin itself.
 * </p>
 *
 * <p>
 * The same ordering has a consequence worth knowing: Oak drives every editor in one hook from a single diff of the
 * commit's before/after states, so nodes this editor writes into the builder are not seen by the validators sharing
 * that hook. The derived children are therefore not node-type or name validated, which is why
 * {@link WorkflowDefinitionUtils} checks the names and configured types it writes itself.
 * </p>
 *
 * @version $Id$
 * @since 0.1.0
 */
public class BpmnXmlSyncEditor extends DefaultEditor
{
    /** The property a homepage uses to name child nodes that it stores. */
    static final String CHILD_NODE_TYPE_PROPERTY = "childNodeType";

    /** The child node type that workflow definitions homepages store. */
    static final String WORKFLOW_DEFINITION_TYPE = "wf:WorkflowDefinition";

    static final String WORKFLOW_VERSION_TYPE = "wf:WorkflowVersion";

    static final String BPMN_XML_FILE_NAME = "bpmn.xml";

    static final String JCR_CONTENT_NODE_NAME = "jcr:content";

    static final String JCR_DATA_PROPERTY = "jcr:data";

    static final String PARSED_HASH_PROPERTY = "bpmnXmlParsedHash";

    static final String PARSED_ELEMENTS_PROPERTY = "bpmnXmlElements";

    static final String PARSED_VOCABULARY_PROPERTY = "bpmnXmlVocabulary";

    static final String BPMN_AUTHORITATIVE_PROPERTY = "bpmnAuthoritative";

    private static final String JCR_PRIMARY_TYPE_PROPERTY = "jcr:primaryType";

    private static final Logger LOGGER = LoggerFactory.getLogger(BpmnXmlSyncEditor.class);

    /**
     * What kind of node this editor instance is looking at, and therefore what its children may be.
     *
     * @since 0.1.0
     */
    private enum Stage
    {
        /** The repository root; only descends into homepages that hold workflow definitions. */
        ROOT,
        /** Somewhere under such a homepage, not yet known to be a {@code wf:WorkflowVersion}. */
        WORKFLOWS_SUBTREE,
        /** A {@code wf:WorkflowVersion} node; only descends into its {@code bpmn.xml} child. */
        WORKFLOW_VERSION,
        /** The {@code bpmn.xml} file node; only descends into its {@code jcr:content} child. */
        BPMN_XML_FILE,
        /** The {@code jcr:content} node whose {@code jcr:data} is the actual BPMN XML source. */
        JCR_CONTENT
    }

    /**
     * The parts of this editor's state that stay the same for every instance in the same commit, regardless of
     * which node it descends into, bundled together so the per-instance constructor stays within the checkstyle
     * parameter limit.
     *
     * <p>The node types are read from the committed state on demand, once, rather than passed in already
     * resolved. This editor is created for every commit in the repository, and only the few that reach a workflow
     * version ever need them.</p>
     *
     * @since 0.1.0
     */
    private static final class CommitContext
    {
        private final NodeState after;

        private final String author;

        private final NodeTypeRegistries registries;

        private NodeTypeRegistry nodeTypes;

        private final Set<String> synced = new HashSet<>();

        CommitContext(final NodeState after, final String author, final NodeTypeRegistries registries)
        {
            this.after = after;
            this.author = author;
            this.registries = registries;
        }

        NodeState after()
        {
            return this.after;
        }

        String author()
        {
            return this.author;
        }

        NodeTypeRegistry nodeTypes()
        {
            if (this.nodeTypes == null) {
                this.nodeTypes = this.registries.of(this.after);
            }
            return this.nodeTypes;
        }

        /**
         * Claims a version's sync for this commit.
         *
         * @param versionPath the version's path
         * @return {@code true} the first time this commit asks about {@code versionPath}
         */
        boolean claimSync(final String versionPath)
        {
            return this.synced.add(versionPath);
        }
    }

    private final Stage stage;

    private final NodeBuilder node;

    private final String path;

    private final CommitContext context;

    private final NodeBuilder workflowVersion;

    private final String workflowVersionPath;

    /**
     * Constructor for the repository root, receiving the whole commit.
     *
     * @param root the root node builder
     * @param after the committed root node state, which the parse reads everything outside the version itself
     *            from: the {@code wf:FlowNodeType} vocabulary, the node type registry that recognizes workflow
     *            versions and previously parsed flow nodes, and whatever a reference parameter names
     * @param author the id of the user who made this commit, recorded as {@code jcr:createdBy} on newly parsed
     *            flow nodes/sequence flows
     * @param registries gives the node types of the committed state
     */
    public BpmnXmlSyncEditor(final NodeBuilder root, final NodeState after, final String author,
        final NodeTypeRegistries registries)
    {
        this(Stage.ROOT, root, "/", new CommitContext(after, author, registries), null, null);
    }

    private BpmnXmlSyncEditor(final Stage stage, final NodeBuilder node, final String path,
        final CommitContext context, final NodeBuilder workflowVersion, final String workflowVersionPath)
    {
        this.stage = stage;
        this.node = node;
        this.path = path;
        this.context = context;
        this.workflowVersion = workflowVersion;
        this.workflowVersionPath = workflowVersionPath;
    }

    @Override
    public Editor childNodeAdded(final String name, final NodeState after)
    {
        return childEditor(name);
    }

    @Override
    public Editor childNodeChanged(final String name, final NodeState before, final NodeState after)
    {
        return childEditor(name);
    }

    @Override
    public Editor childNodeDeleted(final String name, final NodeState before)
    {
        // The source can go away either as the whole file or as just the content node holding its bytes; both leave
        // the derived children describing something that no longer exists.
        final boolean sourceGone = this.stage == Stage.WORKFLOW_VERSION && BPMN_XML_FILE_NAME.equals(name)
            || this.stage == Stage.BPMN_XML_FILE && JCR_CONTENT_NODE_NAME.equals(name);
        if (sourceGone) {
            clearFlowNodes("bpmn.xml was deleted");
        }
        return null;
    }

    private Editor childEditor(final String name)
    {
        return switch (this.stage) {
            case ROOT -> holdsWorkflowDefinitions(this.node.getChildNode(name))
                ? descend(name, Stage.WORKFLOWS_SUBTREE, null, null) : null;
            case WORKFLOWS_SUBTREE -> {
                final NodeBuilder child = this.node.getChildNode(name);
                yield isWorkflowVersion(child) ? descend(name, Stage.WORKFLOW_VERSION, child, childPath(name))
                    : descend(name, Stage.WORKFLOWS_SUBTREE, null, null);
            }
            case WORKFLOW_VERSION -> BPMN_XML_FILE_NAME.equals(name)
                ? descend(name, Stage.BPMN_XML_FILE, this.workflowVersion, this.workflowVersionPath) : null;
            case BPMN_XML_FILE -> JCR_CONTENT_NODE_NAME.equals(name)
                ? descend(name, Stage.JCR_CONTENT, this.workflowVersion, this.workflowVersionPath) : null;
            // Enumerated rather than defaulted, so that a new stage has to say what its children are.
            case JCR_CONTENT -> null;
        };
    }

    private BpmnXmlSyncEditor descend(final String name, final Stage childStage, final NodeBuilder workflowVersion,
        final String workflowVersionPath)
    {
        return new BpmnXmlSyncEditor(childStage, this.node.getChildNode(name), childPath(name), this.context,
            workflowVersion, workflowVersionPath);
    }

    private String childPath(final String name)
    {
        return "/".equals(this.path) ? "/" + name : this.path + "/" + name;
    }

    @Override
    public void propertyAdded(final PropertyState after)
    {
        handleProperty(after);
    }

    @Override
    public void propertyChanged(final PropertyState before, final PropertyState after)
    {
        handleProperty(after);
    }

    @Override
    public void propertyDeleted(final PropertyState before)
    {
        // Losing the bytes is losing the source, even though the file node itself survives.
        if (this.stage == Stage.JCR_CONTENT && JCR_DATA_PROPERTY.equals(before.getName())) {
            clearFlowNodes("its bpmn.xml jcr:data was deleted");
        } else if (this.stage == Stage.WORKFLOW_VERSION && TagManager.TAGS_PROPERTY.equals(before.getName())) {
            keepInvalidTagInStep();
        }
    }

    private void handleProperty(final PropertyState property)
    {
        if (this.stage == Stage.WORKFLOW_VERSION && TagManager.TAGS_PROPERTY.equals(property.getName())) {
            keepInvalidTagInStep();
        } else if (this.stage == Stage.JCR_CONTENT && JCR_DATA_PROPERTY.equals(property.getName())) {
            syncIfNeeded(property);
        } else if (this.stage == Stage.WORKFLOW_VERSION && Entity.REVISION_PROPERTY.equals(property.getName())
            && bpmnIsAuthoritative()) {
            // The engine bumps revision on every event aimed at a version. Checking here keeps a hand-authored
            // version out of syncIfNeeded, which would log each time that its diagram was left alone.
            syncIfNeeded(this.workflowVersion.getChildNode(BPMN_XML_FILE_NAME).getChildNode(JCR_CONTENT_NODE_NAME)
                .getProperty(JCR_DATA_PROPERTY));
        }
    }

    private void clearFlowNodes(final String reason)
    {
        if (!bpmnIsAuthoritative()) {
            LOGGER.debug("Left the flow nodes of WorkflowVersion {} alone ({}): its diagram is not authoritative",
                this.workflowVersionPath, reason);
            return;
        }
        WorkflowDefinitionUtils.clear(this.workflowVersion, this.context.nodeTypes());
        forgetParse();
        recordProblems(List.of());
        LOGGER.debug("Cleared flow nodes for WorkflowVersion {}: {}", this.workflowVersionPath, reason);
    }

    /**
     * Whether this version's diagram is the source of truth.
     *
     * @return {@code true} if the diagram owns this version's flow nodes
     */
    private boolean bpmnIsAuthoritative()
    {
        final PropertyState flag = this.workflowVersion.getProperty(BPMN_AUTHORITATIVE_PROPERTY);
        return flag == null || flag.getValue(Type.BOOLEAN);
    }

    /**
     * Reparses the diagram unless the stored hash says the stored graph already came from these exact bytes. The
     * hash is taken from the blob's stream rather than a decoded string so that a multi-megabyte diagram is never
     * held in memory whole just to find out nothing changed.
     *
     * <p>Two changes start this: new {@code jcr:data}, and a new {@code revision} on a version whose diagram is
     * authoritative. A version is synced at most once per commit, even when a commit changes both.</p>
     *
     * <p>Every parse stores what it read from the vocabulary, which is nothing for a parse that throws. It stores the
     * hash too, unless it failed for a reason other than malformed bytes. {@link StaleVersions} finds a version
     * without a hash, so such a diagram is parsed again. Malformed bytes would fail the same way again.</p>
     *
     * <p>Writing the same bytes again changes nothing Oak can see, so this editor does not run at all. Nor does it
     * run when only the vocabulary changes. {@link BpmnXmlReconciler} then has each version affected parsed again.</p>
     *
     * @param data the diagram's {@code jcr:data}; absent, multi-valued or empty means there is nothing to parse
     */
    private void syncIfNeeded(final PropertyState data)
    {
        if (data == null || data.isArray()) {
            return;
        }
        final Blob bpmnXml = data.getValue(Type.BINARY);
        if (bpmnXml.length() == 0 || !this.context.claimSync(this.workflowVersionPath)) {
            return;
        }
        // RuntimeException is caught alongside the parser's own failures on purpose: a commit editor that throws
        // aborts the entire commit, losing changes that have nothing to do with workflows, so a diagram or a
        // vocabulary entry we cannot make sense of must never cost the user their save.
        String hash = null;
        try (InputStream contents = bpmnXml.getNewStream()) {
            hash = DigestUtils.sha256Hex(contents);
            if (hash.equals(this.workflowVersion.getString(PARSED_HASH_PROPERTY))) {
                return;
            }
            if (!bpmnIsAuthoritative()) {
                // Said out loud, and only when the bytes really changed: a diagram that was edited and had no
                // effect is exactly the kind of nothing-happened that is impossible to guess at. Not a warning,
                // because for a hand-authored version this is the correct outcome rather than a problem.
                LOGGER.info("The diagram of WorkflowVersion {} changed but its flow nodes were left as authored:"
                    + " set {} to true to have the diagram own them", this.workflowVersionPath,
                    BPMN_AUTHORITATIVE_PROPERTY);
                return;
            }
            recordParse(parse(bpmnXml), hash);
            LOGGER.debug("Synced flow nodes for WorkflowVersion {}", this.workflowVersionPath);
        } catch (final SAXException e) {
            recordFailure(e, hash);
        } catch (final ParserConfigurationException | IOException | RuntimeException e) {
            recordFailure(e, null);
        }
    }

    private ParseResult parse(final Blob bpmnXml) throws ParserConfigurationException, SAXException, IOException
    {
        try (InputStream contents = bpmnXml.getNewStream()) {
            return WorkflowDefinitionUtils.parse(contents, this.workflowVersion, this.context.after(),
                this.context.nodeTypes(), this.context.author(), this.workflowVersionPath);
        }
    }

    /**
     * Makes a failure the version's one problem. The commit still succeeds. The flow nodes survive only when the
     * parse threw before clearing them.
     */
    private void recordFailure(final Exception failure, final String hash)
    {
        LOGGER.error("Failed to parse bpmnXml at {}: {}", this.workflowVersionPath, failure.getMessage(), failure);
        ErrorLogger.logError(failure, ErrorContext.of(BpmnXmlSyncEditor.class, "syncFlowNodes")
            .about(this.workflowVersionPath));
        recordParse(ParseResult.ofFailure(this.workflowVersionPath, failure), hash);
    }

    /**
     * Stores the outcome of a parse on the version.
     *
     * @param result what the parse complained about and read from the vocabulary
     * @param hash the hash of the bytes it parsed, or {@code null} to have them parsed again
     */
    private void recordParse(final ParseResult result, final String hash)
    {
        recordProblems(result.problems());
        this.workflowVersion.setProperty(PARSED_ELEMENTS_PROPERTY, result.elements(), Type.STRINGS);
        this.workflowVersion.setProperty(PARSED_VOCABULARY_PROPERTY, result.vocabulary(), Type.STRINGS);
        if (hash == null) {
            this.workflowVersion.removeProperty(PARSED_HASH_PROPERTY);
        } else {
            this.workflowVersion.setProperty(PARSED_HASH_PROPERTY, hash);
        }
    }

    /** Removes what the last parse recorded about its source and the vocabulary it read. */
    private void forgetParse()
    {
        this.workflowVersion.removeProperty(PARSED_HASH_PROPERTY);
        this.workflowVersion.removeProperty(PARSED_ELEMENTS_PROPERTY);
        this.workflowVersion.removeProperty(PARSED_VOCABULARY_PROPERTY);
    }

    /**
     * Tags the version {@code invalid} exactly while it has parse problems. Initial content reloaded with
     * {@code overwriteProperties} replaces the tags and leaves the problems.
     */
    private void keepInvalidTagInStep()
    {
        final PropertyState problems = this.workflowVersion.getProperty(WorkflowVersion.PARSE_PROBLEMS_PROPERTY);
        recordProblems(problems == null ? List.of()
            : StreamSupport.stream(problems.getValue(Type.STRINGS).spliterator(), false).toList());
    }

    /**
     * Stores what a parse complained about on the version, and tags it {@code invalid} exactly while that list is
     * not empty. Other tags are left as they are.
     */
    private void recordProblems(final List<String> lines)
    {
        final Set<String> tags =
            TagProcessor.readTags(this.workflowVersion.getNodeState(), TagManager.TAGS_PROPERTY);
        if (lines.isEmpty()) {
            this.workflowVersion.removeProperty(WorkflowVersion.PARSE_PROBLEMS_PROPERTY);
            tags.remove(WorkflowVersion.INVALID_TAG);
        } else {
            this.workflowVersion.setProperty(WorkflowVersion.PARSE_PROBLEMS_PROPERTY, lines, Type.STRINGS);
            tags.add(WorkflowVersion.INVALID_TAG);
        }
        if (tags.isEmpty()) {
            this.workflowVersion.removeProperty(TagManager.TAGS_PROPERTY);
        } else {
            this.workflowVersion.setProperty(TagManager.TAGS_PROPERTY, tags, Type.STRINGS);
        }
    }

    /**
     * Whether a child of the root is a homepage holding workflow definitions, identified by its own
     * {@code childNodeType} property so a deployment can add trees beyond {@code /Workflows} and
     * {@code /SystemWorkflows}.
     *
     * @param node the root child to consider
     * @return {@code true} if it is a homepage holding workflow definitions
     */
    private static boolean holdsWorkflowDefinitions(final NodeBuilder node)
    {
        return WORKFLOW_DEFINITION_TYPE.equals(node.getString(CHILD_NODE_TYPE_PROPERTY));
    }

    /**
     * Whether this node is a workflow version, accepting subtypes: the node types in
     * {@code workflowDefinitions.cnd} are meant to be extended, and a subtype whose diagram is silently never
     * parsed would be the least visible way to fail.
     *
     * @param node the node to consider
     * @return {@code true} if it is a {@code wf:WorkflowVersion}, or a subtype of one
     */
    private boolean isWorkflowVersion(final NodeBuilder node)
    {
        return this.context.nodeTypes().isOrExtends(node.getName(JCR_PRIMARY_TYPE_PROPERTY), WORKFLOW_VERSION_TYPE);
    }
}
