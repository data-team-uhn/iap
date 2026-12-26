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

import java.util.Collection;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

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

    private static final String FLOW_NODE_TYPE_TYPE = "wf:FlowNodeType";

    /** Each entry, with the node it was read from. */
    private final Map<FlowNodeTypeCandidate, NodeState> entries = new LinkedHashMap<>();

    private final FlowNodeTypeMatcher matcher;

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
        this.matcher = new FlowNodeTypeMatcher(this.entries.keySet());
    }

    /**
     * Collects the entries in a subtree. An entry is recognized by its node type rather than by carrying an
     * {@code xmlElement}, which a parameter or any other unstructured child may carry too. Everything under an
     * entry is part of it, so the walk does not descend into one.
     */
    private void collect(final String path, final NodeState node, final NodeTypeRegistry nodeTypes)
    {
        if (nodeTypes.isOfType(node, FLOW_NODE_TYPE_TYPE)) {
            final FlowNodeTypeCandidate candidate = FlowNodeTypeCandidate.of(path, node, nodeTypes);
            if (candidate != null) {
                this.entries.put(candidate, node);
            }
            return;
        }
        for (final String child : node.getChildNodeNames()) {
            collect(path + "/" + child, node.getChildNode(child), nodeTypes);
        }
    }

    /**
     * Fingerprints the entries that matching some elements would consult: those the elements match, those passed
     * over as unusable, and those a generic task names in its {@code iap:handler}. An entry's fingerprint changes
     * whenever the entry does.
     *
     * @param elements the elements, as {@link ParseResult#elements()} lists them
     * @return the fingerprints, as {@link ParseResult#vocabulary()} lists them
     * @throws IllegalArgumentException if an element is not in the format a parse writes
     */
    @NotNull
    public Set<String> consultedFor(@NotNull final Collection<String> elements)
    {
        return elements.stream().map(ElementSignature::parse).map(this::match)
            .flatMap(FlowNodeTypeMatcher.Match::consulted).map(this::fingerprint).collect(Collectors.toSet());
    }

    /**
     * Matches an element against these entries.
     *
     * @param signature the element's signature
     * @return the entry it matches, and those consulted along the way
     */
    FlowNodeTypeMatcher.Match match(final ElementSignature signature)
    {
        return this.matcher.match(signature);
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

    /** An entry's path, identity and content. An unusable entry has no identity, so becoming usable changes it. */
    private String fingerprint(final FlowNodeTypeCandidate entry)
    {
        return Stream.of(entry.path(), entry.usable() ? entry.identifier() : "",
            new EntryDigest(Objects.requireNonNull(this.entries.get(entry))).value())
            .collect(Collectors.joining("@"));
    }
}
