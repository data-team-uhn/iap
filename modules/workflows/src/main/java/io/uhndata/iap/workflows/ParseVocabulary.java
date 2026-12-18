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

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.SortedSet;
import java.util.TreeSet;

import org.apache.jackrabbit.oak.spi.state.NodeState;
import org.w3c.dom.Element;

import io.uhndata.iap.utils.NodeTypeRegistry;

/**
 * The vocabulary one parse matches its elements against. It remembers which elements were matched and which entries
 * were consulted.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class ParseVocabulary
{
    private final Map<FlowNodeTypeCandidate, FlowNodeTypeInfo> entries = new LinkedHashMap<>();

    private final FlowNodeTypeMatcher matcher;

    private final SortedSet<String> elements = new TreeSet<>();

    private final SortedSet<String> consulted = new TreeSet<>();

    /**
     * Loads the vocabulary, each entry in full.
     *
     * @param root the committed repository root
     * @param nodeTypes the committed node types
     */
    ParseVocabulary(final NodeState root, final NodeTypeRegistry nodeTypes)
    {
        final VocabularyEntries installed = new VocabularyEntries(root, nodeTypes);
        installed.nodes().forEach((candidate, node) ->
            this.entries.put(candidate, FlowNodeTypeInfo.from(candidate, node, root, nodeTypes)));
        this.matcher = installed.matcher();
    }

    /**
     * Matches an element, and remembers the element and the entries consulted.
     *
     * @param element a child of the BPMN process
     * @return the entry it matches, and those consulted along the way
     */
    FlowNodeTypeMatcher.Match match(final Element element)
    {
        final ElementSignature signature = ElementSignature.of(element);
        final FlowNodeTypeMatcher.Match match = this.matcher.match(signature);
        this.elements.add(signature.toString());
        match.consulted().map(FlowNodeTypeCandidate::fingerprint).forEach(this.consulted::add);
        return match;
    }

    /**
     * The whole of a matched entry.
     *
     * @param candidate an entry this vocabulary matched
     * @return the entry as the parser reads it
     */
    FlowNodeTypeInfo entry(final FlowNodeTypeCandidate candidate)
    {
        return this.entries.get(candidate);
    }

    /**
     * What the parse has to report once every element is matched.
     *
     * @param problems where the parse collected its complaints
     * @return the parse's result
     */
    ParseResult result(final ParseProblems problems)
    {
        return new ParseResult(problems.lines(), List.copyOf(this.elements), List.copyOf(this.consulted));
    }
}
