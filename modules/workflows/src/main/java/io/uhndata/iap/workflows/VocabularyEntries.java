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
package io.uhndata.iap.workflows;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.UnaryOperator;

import org.apache.jackrabbit.oak.api.PropertyState;
import org.apache.jackrabbit.oak.api.Type;
import org.apache.jackrabbit.oak.spi.state.NodeState;
import org.jetbrains.annotations.NotNull;

import io.uhndata.iap.utils.NodeTypeRegistry;

/**
 * The entries under {@code /WorkflowTypes} that BPMN elements are matched against, as one state of Oak holds them.
 * Both the parse and the check that a parse still stands read them here, so the two always agree on what is there.
 *
 * <p>Oak's node states are read directly, without access control: every entry counts, whoever can read it.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
public final class VocabularyEntries
{
    private static final String ROOT_NAME = "WorkflowTypes";

    private static final String JCR_PRIMARY_TYPE_PROPERTY = "jcr:primaryType";

    private static final String FLOW_NODE_TYPE_TYPE = "wf:FlowNodeType";

    private static final String PRIORITY_PROPERTY = "priority";

    /** Each entry, with the node it was read from. */
    private final Map<FlowNodeTypeCandidate, NodeState> entries = new LinkedHashMap<>();

    /**
     * Reads every {@code wf:FlowNodeType} under {@code /WorkflowTypes}.
     *
     * @param root the repository root to read from
     * @param nodeTypes the node types registered in that same state
     */
    public VocabularyEntries(@NotNull final NodeState root, @NotNull final NodeTypeRegistry nodeTypes)
    {
        final NodeState types = root.getChildNode(ROOT_NAME);
        for (final String child : types.getChildNodeNames()) {
            collect(child, types.getChildNode(child), nodeTypes);
        }
    }

    /**
     * Collects the entries in a subtree. An entry is recognized by its node type rather than by carrying an
     * {@code xmlElement}, which a parameter or any other unstructured child may carry too. Everything under an
     * entry is part of it, so the walk does not descend into one.
     */
    private void collect(final String path, final NodeState node, final NodeTypeRegistry nodeTypes)
    {
        if (nodeTypes.isOrExtends(node.getName(JCR_PRIMARY_TYPE_PROPERTY), FLOW_NODE_TYPE_TYPE)) {
            final FlowNodeTypeCandidate candidate =
                FlowNodeTypeCandidate.of(path, textOf(node), node.getLong(PRIORITY_PROPERTY));
            if (candidate != null) {
                this.entries.put(candidate, node);
            }
            return;
        }
        for (final String child : node.getChildNodeNames()) {
            collect(path + "/" + child, node.getChildNode(child), nodeTypes);
        }
    }

    private static UnaryOperator<String> textOf(final NodeState node)
    {
        return name -> {
            final PropertyState property = node.getProperty(name);
            return property == null || property.isArray() ? null : property.getValue(Type.STRING);
        };
    }

    /**
     * Prepares to match elements against these entries.
     *
     * @return a matcher over every entry read
     */
    @NotNull
    public FlowNodeTypeMatcher matcher()
    {
        return new FlowNodeTypeMatcher(this.entries.keySet());
    }

    /**
     * The entries, each with the node it was read from.
     *
     * @return the entries in the order they were found; empty when {@code /WorkflowTypes} holds none
     */
    Map<FlowNodeTypeCandidate, NodeState> nodes()
    {
        return Collections.unmodifiableMap(this.entries);
    }
}
