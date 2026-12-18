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

import java.util.List;

import javax.jcr.Node;
import javax.jcr.Session;
import javax.jcr.SimpleCredentials;

import org.apache.jackrabbit.oak.Oak;
import org.apache.jackrabbit.oak.api.Type;
import org.apache.jackrabbit.oak.jcr.Jcr;
import org.apache.jackrabbit.oak.plugins.memory.MemoryNodeStore;
import org.apache.jackrabbit.oak.spi.commit.CommitInfo;
import org.apache.jackrabbit.oak.spi.commit.EmptyHook;
import org.apache.jackrabbit.oak.spi.state.NodeBuilder;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import io.uhndata.iap.workflows.ParseFixture;
import io.uhndata.iap.workflows.ParseResult;
import io.uhndata.iap.workflows.testing.NodeTypesFixture;
import io.uhndata.iap.workflows.testing.VocabularyFixture;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link InstalledVocabulary}: whether a version's recorded parse still matches the vocabulary in a
 * node store. The versions are written through JCR on the same store.
 *
 * @version $Id$
 * @since 0.1.0
 */
class InstalledVocabularyTest
{
    private static final String START_EVENT = "startEvent|child:|ext:|handler:";

    private final MemoryNodeStore store = new MemoryNodeStore();

    private Session session;

    @BeforeEach
    void openARepository() throws Exception
    {
        this.session = new Jcr(new Oak(this.store)).createRepository()
            .login(new SimpleCredentials("admin", "admin".toCharArray()));
    }

    @AfterEach
    void close()
    {
        this.session.logout();
    }

    @Test
    void agreesWithTheParserOnWhatEachElementConsults() throws Exception
    {
        final NodeBuilder root = this.store.getRoot().builder();
        NodeTypesFixture.register(root);
        VocabularyFixture.entry(root, "ServiceTask", "bpmn:serviceTask", VocabularyFixture.ACTIVITY, 0)
            .setProperty("category", List.of("Service Task"), Type.STRINGS);
        VocabularyFixture.handler(root, "AddTag", "iap:addTag")
            .setProperty("jcr:lastModified", "2026-12-15T10:18:22.699-05:00", Type.DATE);
        VocabularyFixture.handler(root, "SetState", "iap:setState");
        VocabularyFixture.entry(root, "Broken", "bpmn:startEvent", "", 5);
        VocabularyFixture.entry(root, "Unmatchable", "bpmn:startEvent", "wf:StartEvent", 5)
            .removeProperty("xmlElement");
        root.child(VocabularyFixture.WORKFLOW_TYPES).child("events")
            .setProperty("jcr:primaryType", "nt:unstructured", Type.NAME)
            .child("Start")
            .setProperty("jcr:primaryType", "wf:CatchingEventType", Type.NAME)
            .setProperty("jcr:uuid", "start-id")
            .setProperty("jcrNodeType", "wf:StartEvent")
            .setProperty("xmlElement", "bpmn:startEvent");
        root.child(VocabularyFixture.WORKFLOW_TYPES)
            .setProperty("jcr:primaryType", "nt:unstructured", Type.NAME);
        this.store.merge(root, EmptyHook.INSTANCE, CommitInfo.EMPTY);
        this.session.refresh(false);

        final ParseResult parse = ParseFixture.result(this.store.getRoot().builder(),
            "<bpmn:startEvent id=\"start\"/>" + ParseFixture.serviceTask("one", "<iap:addTag/>")
                + "<bpmn:serviceTask id=\"two\" iap:handler=\"setState\"/>");

        assertEquals(5, parse.vocabulary().size(), "every entry but the unmatchable one is consulted");
        assertTrue(installed().stillAnswers(versionParsedAs(parse)));
    }

    @Test
    void agreesWithAParseThatFoundNoVocabulary() throws Exception
    {
        assertTrue(installed().stillAnswers(
            versionParsedAs(new ParseResult(List.of(), List.of(START_EVENT), List.of()))));
    }

    @Test
    void disagreesWithAnEarlierParseOnceTheVocabularyIsGone() throws Exception
    {
        assertFalse(installed().stillAnswers(
            versionParsedAs(new ParseResult(List.of(), List.of(START_EVENT), List.of("StartEvent@start-id@")))));
    }

    private InstalledVocabulary installed()
    {
        return new InstalledVocabulary(this.store.getRoot(), NodeTypesFixture.nodeTypesOf(this.store.getRoot()));
    }

    private Node versionParsedAs(final ParseResult parse) throws Exception
    {
        final Node version = this.session.getRootNode().addNode("version", "nt:unstructured");
        version.setProperty(BpmnXmlSyncEditor.PARSED_ELEMENTS_PROPERTY, parse.elements().toArray(String[]::new));
        version.setProperty(BpmnXmlSyncEditor.PARSED_VOCABULARY_PROPERTY,
            parse.vocabulary().toArray(String[]::new));
        return version;
    }
}
