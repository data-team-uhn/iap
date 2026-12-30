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
    private NodeBuilder root;

    @BeforeEach
    void declareAGenericAndAHandlerEntry()
    {
        this.root = VocabularyFixture.repository();
        VocabularyFixture.entry(this.root, "ServiceTask", "bpmn:serviceTask", VocabularyFixture.ACTIVITY, 0);
        VocabularyFixture.handler(this.root, "AddTag", "iap:addTag");
        VocabularyFixture.handler(this.root, "SetState", "iap:setState");
    }

    @Test
    void recordsEachKindOfElementOnceWithTheEntryItMatched() throws Exception
    {
        final ParseResult result = result(this.root,
            serviceTask("one", "<iap:addTag/>") + serviceTask("two", "<iap:addTag/>"));

        assertEquals(List.of("serviceTask|child:extensionElements|ext:addTag|handler:"), result.elements());
        assertConsulted(result, "AddTag");
    }

    @Test
    void recordsTheEntryATaskNamesByAttribute() throws Exception
    {
        final ParseResult result = result(this.root, "<bpmn:serviceTask id=\"one\" iap:handler=\"setState\"/>");

        assertEquals(List.of("serviceTask|child:|ext:|handler:setState"), result.elements());
        assertConsulted(result, "ServiceTask", "SetState");
    }

    @Test
    void recordsAnElementNoEntryMatches() throws Exception
    {
        final ParseResult result = result(this.root, "<bpmn:startEvent id=\"start\"><bpmn:outgoing>f</bpmn:outgoing>"
            + "<bpmn:timerEventDefinition/></bpmn:startEvent>");

        assertEquals(List.of("startEvent|child:outgoing,timerEventDefinition|ext:|handler:"), result.elements());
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

        assertConsulted(result(this.root, "<bpmn:startEvent id=\"start\"/>"), "events/Start");
    }

    @Test
    void matchesAnEntryThatRequiresAnyChild() throws Exception
    {
        VocabularyFixture.entry(this.root, "Reached", "bpmn:serviceTask", VocabularyFixture.ACTIVITY, 5)
            .setProperty("xmlChildElement", "bpmn:incoming");

        assertConsulted(result(this.root,
            "<bpmn:serviceTask id=\"one\"><bpmn:incoming>f</bpmn:incoming></bpmn:serviceTask>"), "Reached");
    }

    @Test
    void doesNotReadAnEntryWhosePropertyHoldsAList() throws Exception
    {
        this.root.child(VocabularyFixture.WORKFLOW_TYPES).child("ServiceTask")
            .setProperty("xmlElement", List.of("bpmn:serviceTask"), Type.STRINGS);

        assertEquals(List.of(), result(this.root, "<bpmn:serviceTask id=\"one\"/>").vocabulary());
    }

    /** Checks which entries a parse consulted, by their paths under {@code /WorkflowTypes}. */
    private static void assertConsulted(final ParseResult result, final String... paths)
    {
        assertEquals(List.of(paths),
            result.vocabulary().stream().map(entry -> entry.substring(0, entry.indexOf('@'))).toList());
    }
}
