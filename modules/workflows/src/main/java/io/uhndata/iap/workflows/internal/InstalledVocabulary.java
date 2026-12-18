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

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import javax.jcr.Node;
import javax.jcr.RepositoryException;
import javax.jcr.Value;

import org.apache.jackrabbit.oak.spi.state.NodeState;

import io.uhndata.iap.utils.NodeTypeRegistry;
import io.uhndata.iap.workflows.ElementSignature;
import io.uhndata.iap.workflows.FlowNodeTypeCandidate;
import io.uhndata.iap.workflows.FlowNodeTypeMatcher;
import io.uhndata.iap.workflows.VocabularyEntries;

/**
 * The vocabulary as it is installed now, for telling whether a version's last parse still stands. A parse stands
 * while parsing the same elements again would consult the same entries, unchanged.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class InstalledVocabulary
{
    private final FlowNodeTypeMatcher matcher;

    /**
     * Reads the vocabulary as one state of Oak holds it.
     *
     * @param root the repository root to read from
     * @param nodeTypes the node types registered in that same state
     */
    InstalledVocabulary(final NodeState root, final NodeTypeRegistry nodeTypes)
    {
        this.matcher = new VocabularyEntries(root, nodeTypes).matcher();
    }

    /**
     * Whether parsing a version's diagram again would consult the entries its last parse did, unchanged.
     *
     * @param version a {@code wf:WorkflowVersion}
     * @return {@code false} also if the version does not say what its last parse read, or says it in a format this
     *         code does not write
     * @throws RepositoryException if the version cannot be read
     */
    boolean stillAnswers(final Node version) throws RepositoryException
    {
        if (!version.hasProperty(BpmnXmlSyncEditor.PARSED_ELEMENTS_PROPERTY)
            || !version.hasProperty(BpmnXmlSyncEditor.PARSED_VOCABULARY_PROPERTY)) {
            return false;
        }
        try {
            return consultedFor(lines(version, BpmnXmlSyncEditor.PARSED_ELEMENTS_PROPERTY))
                .equals(lines(version, BpmnXmlSyncEditor.PARSED_VOCABULARY_PROPERTY));
        } catch (final IllegalArgumentException e) {
            return false;
        }
    }

    private Set<String> consultedFor(final Set<String> elements)
    {
        return elements.stream().map(ElementSignature::parse).map(this.matcher::match)
            .flatMap(FlowNodeTypeMatcher.Match::consulted).map(FlowNodeTypeCandidate::fingerprint)
            .collect(Collectors.toSet());
    }

    private static Set<String> lines(final Node version, final String name) throws RepositoryException
    {
        final List<String> lines = new ArrayList<>();
        for (final Value value : version.getProperty(name).getValues()) {
            lines.add(value.getString());
        }
        return Set.copyOf(lines);
    }
}
