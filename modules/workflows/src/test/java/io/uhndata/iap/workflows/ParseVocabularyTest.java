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

import org.apache.jackrabbit.oak.api.Type;
import org.apache.jackrabbit.oak.spi.state.NodeBuilder;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import io.uhndata.iap.workflows.testing.VocabularyFixture;

import static io.uhndata.iap.workflows.ParseFixture.result;
import static io.uhndata.iap.workflows.ParseFixture.serviceTask;
import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * Unit tests for what {@link WorkflowDefinitionUtils#parse} records about the vocabulary it read.
 *
 * @version $Id$
 * @since 0.1.0
 */
class ParseVocabularyTest
{
    private static final String MODIFIED = "2026-12-15T10:00:00.000Z";

    private NodeBuilder root;

    @BeforeEach
    void declareAGenericAndAHandlerEntry()
    {
        this.root = VocabularyFixture.repository();
        VocabularyFixture.entry(this.root, "ServiceTask", "bpmn:serviceTask", VocabularyFixture.ACTIVITY, 0);
        VocabularyFixture.handler(this.root, "AddTag", "iap:addTag")
            .setProperty("jcr:lastModified", MODIFIED, Type.DATE);
        VocabularyFixture.handler(this.root, "SetState", "iap:setState");
    }

    @Test
    void recordsEachKindOfElementOnceWithTheEntryItMatched() throws Exception
    {
        final ParseResult result = result(this.root,
            serviceTask("one", "<iap:addTag/>") + serviceTask("two", "<iap:addTag/>"));

        assertEquals(List.of("serviceTask|child:|ext:addTag|handler:"), result.elements());
        assertEquals(List.of("AddTag@" + VocabularyFixture.id("AddTag") + "@" + MODIFIED), result.vocabulary());
    }

    @Test
    void recordsTheEntryATaskNamesByAttribute() throws Exception
    {
        final ParseResult result = result(this.root, "<bpmn:serviceTask id=\"one\" iap:handler=\"setState\"/>");

        assertEquals(List.of("serviceTask|child:|ext:|handler:setState"), result.elements());
        assertEquals(List.of(unstamped("ServiceTask"), unstamped("SetState")), result.vocabulary());
    }

    @Test
    void recordsAnElementNoEntryMatches() throws Exception
    {
        final ParseResult result = result(this.root, "<bpmn:startEvent id=\"start\"><bpmn:outgoing>f</bpmn:outgoing>"
            + "<bpmn:timerEventDefinition/></bpmn:startEvent>");

        assertEquals(List.of("startEvent|child:timerEventDefinition|ext:|handler:"), result.elements());
        assertEquals(List.of(), result.vocabulary());
    }

    @Test
    void namesAnEntryInAFolderByItsPath() throws Exception
    {
        this.root.child(VocabularyFixture.WORKFLOW_TYPES).child("events").child("Start")
            .setProperty("jcr:primaryType", "wf:FlowNodeType", Type.NAME)
            .setProperty("jcr:uuid", "start-id")
            .setProperty("jcrNodeType", "wf:StartEvent")
            .setProperty("xmlElement", "bpmn:startEvent");

        assertEquals(List.of("events/Start@start-id@"),
            result(this.root, "<bpmn:startEvent id=\"start\"/>").vocabulary());
    }

    @Test
    void doesNotReadAnEntryWhosePropertyHoldsAList() throws Exception
    {
        this.root.child(VocabularyFixture.WORKFLOW_TYPES).child("ServiceTask")
            .setProperty("xmlElement", List.of("bpmn:serviceTask"), Type.STRINGS);

        assertEquals(List.of(), result(this.root, "<bpmn:serviceTask id=\"one\"/>").vocabulary());
    }

    private static String unstamped(final String name)
    {
        return name + "@" + VocabularyFixture.id(name) + "@";
    }
}
