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

import java.util.List;
import java.util.Set;
import java.util.function.Consumer;

import org.apache.jackrabbit.oak.api.Type;
import org.apache.jackrabbit.oak.spi.state.NodeBuilder;
import org.apache.jackrabbit.oak.spi.state.NodeState;
import org.junit.jupiter.api.Test;

import io.uhndata.iap.workflows.testing.NodeTypesFixture;
import io.uhndata.iap.workflows.testing.VocabularyFixture;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;

/**
 * Unit tests for {@link VocabularyEntries}: which entries it reads, and which changes to one its fingerprint shows.
 *
 * @version $Id$
 * @since 0.1.0
 */
class VocabularyEntriesTest
{
    private static final String ENTRY = "AddTag";

    private final NodeBuilder root = VocabularyFixture.repository();

    @Test
    void readsAnEntryByItsProperties()
    {
        VocabularyFixture.handler(this.root, ENTRY, "iap:addTag").setProperty("xmlChildElement", "bpmn:script");

        assertEquals(Set.of(new FlowNodeTypeCandidate(ENTRY, "serviceTask", "script", "addTag", 10,
            VocabularyFixture.id(ENTRY), VocabularyFixture.ACTIVITY)), entries().nodes().keySet());
    }

    @Test
    void namesAnEntryInAFolderByItsPath()
    {
        VocabularyFixture.handler(this.root, ENTRY, "iap:addTag");
        final NodeState entry = types().getChildNode(ENTRY).getNodeState();
        types().child("handlers").setChildNode("Nested", entry);

        assertEquals(Set.of(ENTRY, "handlers/Nested"), Set.copyOf(entries().nodes().keySet().stream()
            .map(FlowNodeTypeCandidate::path).toList()));
    }

    @Test
    void skipsAnEntryThatNamesNoElement()
    {
        VocabularyFixture.handler(this.root, ENTRY, "iap:addTag").removeProperty("xmlElement");

        assertEquals(Set.of(), entries().nodes().keySet());
    }

    @Test
    void showsAnyEditOfAnEntry()
    {
        assertShown(entry -> entry.setProperty("description", "Adds a tag"));
        assertShown(entry -> entry.setProperty("category", List.of("Service Task"), Type.STRINGS));
        assertShown(entry -> entry.child("tag").setProperty("minValues", 0L));
        assertShown(entry -> entry.child("tag").remove());
        assertShown(entry -> entry.setProperty("jcr:uuid", "another"));
        assertShown(entry -> entry.setProperty("jcrNodeType", "wf:Unregistered"));
    }

    @Test
    void doesNotShowWhatTheRepositoryKeepsAboutAnEntry()
    {
        assertHidden(entry -> entry.setProperty("jcr:lastModified", "2026-12-24T10:00:00.000Z"));
        assertHidden(entry -> entry.setProperty("revision", "r2"));
        assertHidden(entry -> entry.child("rep:policy").setProperty("any", "thing"));
        assertHidden(entry -> entry.setProperty(":childOrder", List.of("tag"), Type.NAMES));
    }

    @Test
    void tellsAValueFromAListOfOne()
    {
        final Set<String> single = fingerprintAfter(entry -> entry.setProperty("category", "Service Task"));
        final Set<String> list =
            fingerprintAfter(entry -> entry.setProperty("category", List.of("Service Task"), Type.STRINGS));

        assertNotEquals(single, list);
    }

    private void assertShown(final Consumer<NodeBuilder> edit)
    {
        assertNotEquals(fingerprintAfter(entry -> { }), fingerprintAfter(edit));
    }

    private void assertHidden(final Consumer<NodeBuilder> edit)
    {
        assertEquals(fingerprintAfter(entry -> { }), fingerprintAfter(edit));
    }

    /** The fingerprint of an entry with one parameter, once edited. */
    private Set<String> fingerprintAfter(final Consumer<NodeBuilder> edit)
    {
        types().getChildNode(ENTRY).remove();
        final NodeBuilder entry = VocabularyFixture.handler(this.root, ENTRY, "iap:addTag");
        VocabularyFixture.parameter(entry, "tag", "text", 1, 1);
        edit.accept(entry);
        return entries().consultedFor(List.of("serviceTask|child:|ext:addTag|handler:"));
    }

    private NodeBuilder types()
    {
        return this.root.child(VocabularyFixture.WORKFLOW_TYPES);
    }

    private VocabularyEntries entries()
    {
        final NodeState state = this.root.getNodeState();
        return new VocabularyEntries(state, NodeTypesFixture.nodeTypesOf(state));
    }
}
