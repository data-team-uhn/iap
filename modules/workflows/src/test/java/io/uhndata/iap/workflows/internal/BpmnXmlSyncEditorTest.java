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
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.stream.StreamSupport;

import javax.jcr.RepositoryException;

import org.apache.commons.codec.digest.DigestUtils;
import org.apache.jackrabbit.oak.api.Blob;
import org.apache.jackrabbit.oak.api.CommitFailedException;
import org.apache.jackrabbit.oak.api.PropertyState;
import org.apache.jackrabbit.oak.api.Type;
import org.apache.jackrabbit.oak.plugins.memory.EmptyNodeState;
import org.apache.jackrabbit.oak.spi.commit.CommitInfo;
import org.apache.jackrabbit.oak.spi.commit.EditorHook;
import org.apache.jackrabbit.oak.spi.state.NodeBuilder;
import org.apache.jackrabbit.oak.spi.state.NodeState;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import io.uhndata.iap.errortracking.api.ErrorLogger;
import io.uhndata.iap.errortracking.api.ErrorLoggerService;
import io.uhndata.iap.utils.NodeTypeRegistries;
import io.uhndata.iap.utils.NodeTypeRegistry;
import io.uhndata.iap.workflows.testing.NodeTypesFixture;
import io.uhndata.iap.workflows.testing.VocabularyFixture;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link BpmnXmlSyncEditor} and {@link BpmnXmlSyncEditorProvider}, driving full commits through an
 * {@link EditorHook} the same way the repository does.
 *
 * @version $Id$
 * @since 0.1.0
 */
class BpmnXmlSyncEditorTest
{
    private static final String PRIMARY_TYPE = "jcr:primaryType";

    private static final String HASH_PROPERTY = "bpmnXmlParsedHash";

    private static final String ELEMENTS_PROPERTY = "bpmnXmlElements";

    private static final String VOCABULARY_PROPERTY = "bpmnXmlVocabulary";

    private static final String PARSE_PROBLEMS = "parseProblems";

    private static final String TAGS = "tags";

    private static final String INVALID = "invalid";

    private static final String AUTHORITATIVE = "bpmnAuthoritative";

    private static final String HANDLER = "handler";

    private static final String REVISION = "revision";

    private static final String BARE_FLOW_NODE = "bareFlowNode";

    private static final String IAP_NS = "https://iap.uhndata.io/bpmn";

    private static final String SV_NS = "http://www.jcp.org/jcr/sv/1.0";

    private static final String WORKFLOWS_PATH = "Workflows";

    private static final String DEFINITION_NAME = "Approval";

    private static final String VERSION_NAME = "1.0";

    private static final String BPMN_XML = "bpmn.xml";

    private static final String JCR_DATA = "jcr:data";

    private static final String JCR_CONTENT = "jcr:content";

    private static final String START_1 = "start1";

    private static final String TASK_1 = "task1";

    private static final String END_1 = "end1";

    private static final String FLOW_1 = "flow1";

    private static final String FLOW_2 = "flow2";

    private static final String ONLY_START = "onlyStart";

    private static final String FLOW_NODE_TYPE = "flowNodeType";

    private static final String CANCEL_ACTIVITY = "cancelActivity";

    private static final String RESOURCE_SUPER_TYPE = "sling:resourceSuperType";

    private static final String WORKFLOW_TYPES = "WorkflowTypes";

    private static final String XML_CHILD_ELEMENT = "xmlChildElement";

    private static final String XML_LOCATION = "xmlLocation";

    private static final String TEXT = "text";

    private static final String ACTIVITY = "wf:Activity";

    private static final String SERVICE_TASK = "ServiceTask";

    private static final String PROCESS_OPEN = "  <bpmn:process id=\"process1\">\n";

    private static final String PROCESS_CLOSE = "  </bpmn:process>\n";

    private static final String DEFS_OPEN =
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
        + "<bpmn:definitions xmlns:bpmn=\"http://www.omg.org/spec/BPMN/20100524/MODEL\" id=\"defs1\">\n";

    private static final String DEFS_CLOSE = "</bpmn:definitions>\n";

    /** {@link #DEFS_OPEN} with the IAP extension namespace declared, which every {@code iap:} name needs. */
    private static final String DEFS_OPEN_IAP = DEFS_OPEN.replace("<bpmn:definitions",
        "<bpmn:definitions xmlns:iap=\"" + IAP_NS + "\"");

    private static final String START_EVENT_XML =
        DEFS_OPEN
        + PROCESS_OPEN
        + "    <bpmn:startEvent id=\"start1\" name=\"Start\"/>\n"
        + "    <bpmn:userTask id=\"task1\" name=\"Review\"/>\n"
        + "    <bpmn:endEvent id=\"end1\" name=\"End\"/>\n"
        + "    <bpmn:sequenceFlow id=\"flow1\" sourceRef=\"start1\" targetRef=\"task1\"/>\n"
        + "    <bpmn:sequenceFlow id=\"flow2\" sourceRef=\"task1\" targetRef=\"end1\"/>\n"
        + PROCESS_CLOSE
        + DEFS_CLOSE;

    private static final String REPARSED_XML =
        DEFS_OPEN
        + PROCESS_OPEN
        + "    <bpmn:startEvent id=\"onlyStart\" name=\"Only\"/>\n"
        + PROCESS_CLOSE
        + DEFS_CLOSE;

    /** A diagram the author must fix: an arc guarded by an expression the engine cannot evaluate. */
    private static final String GUARDED_BY_EXPRESSION_XML =
        DEFS_OPEN
        + PROCESS_OPEN
        + "    <bpmn:startEvent id=\"start1\"/>\n"
        + "    <bpmn:endEvent id=\"end1\"/>\n"
        + "    <bpmn:sequenceFlow id=\"flow1\" sourceRef=\"start1\" targetRef=\"end1\">\n"
        + "      <bpmn:conditionExpression>${approved}</bpmn:conditionExpression>\n"
        + "    </bpmn:sequenceFlow>\n"
        + PROCESS_CLOSE
        + DEFS_CLOSE;

    private static final String NO_PROCESS_XML =
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
        + "<bpmn:definitions xmlns:bpmn=\"http://www.omg.org/spec/BPMN/20100524/MODEL\" id=\"defs1\"/>\n";

    /**
     * Exercises every matching branch. Two candidates share one element, for priority ordering and for matching
     * with and without the required child. One element type has no configured candidate at all, and another's only
     * candidate lacks its required child. There is an element missing its {@code id}, a non-BPMN-namespaced child,
     * and literal properties and attribute parameters. Every {@code SequenceFlow} branch is there too: missing refs,
     * unknown source, unknown target, name, condition and default.
     */
    private static final String RICH_XML =
        DEFS_OPEN_IAP
        + PROCESS_OPEN
        + "    <other:note xmlns:other=\"urn:test\">hi</other:note>\n"
        + "    <bpmn:startEvent name=\"NoId\"/>\n"
        + "    <bpmn:startEvent id=\"start1\" name=\"Start\"/>\n"
        + "    <bpmn:startEvent id=\"msgStart1\" name=\"MsgStart\">\n"
        + "      <bpmn:messageEventDefinition/>\n"
        + "    </bpmn:startEvent>\n"
        + "    <bpmn:userTask id=\"task1\" name=\"Review\" iap:priority=\"7\"\n"
        + "        iap:asynchronous=\"1\" default=\"flow2\"/>\n"
        + "    <bpmn:intermediateCatchEvent id=\"ice1\">\n"
        + "      <bpmn:timerEventDefinition/>\n"
        + "    </bpmn:intermediateCatchEvent>\n"
        + "    <bpmn:exclusiveGateway id=\"gw1\"/>\n"
        + "    <bpmn:endEvent id=\"end1\" name=\"End\"/>\n"
        + "    <bpmn:endEvent id=\"end2\"/>\n"
        + "    <bpmn:sequenceFlow id=\"flow1\" sourceRef=\"start1\" targetRef=\"task1\" name=\"Proceed\">\n"
        + "      <bpmn:conditionExpression> </bpmn:conditionExpression>\n"
        + "    </bpmn:sequenceFlow>\n"
        + "    <bpmn:sequenceFlow id=\"flow2\" sourceRef=\"task1\" targetRef=\"end1\">\n"
        + "      <bpmn:conditionExpression>${approved}</bpmn:conditionExpression>\n"
        + "    </bpmn:sequenceFlow>\n"
        + "    <bpmn:sequenceFlow id=\"flowBad\" targetRef=\"end1\"/>\n"
        + "    <bpmn:sequenceFlow id=\"flowNoTarget\" sourceRef=\"start1\"/>\n"
        + "    <bpmn:sequenceFlow id=\"flowUnknown\" sourceRef=\"ghost\" targetRef=\"end1\"/>\n"
        + "    <bpmn:sequenceFlow id=\"flowGhostTarget\" sourceRef=\"start1\" targetRef=\"ghost\"/>\n"
        + PROCESS_CLOSE
        + DEFS_CLOSE;

    private static final String GATEWAY_XML =
        DEFS_OPEN + PROCESS_OPEN + "    <bpmn:exclusiveGateway id=\"gateway\"/>\n" + PROCESS_CLOSE + DEFS_CLOSE;

    private final ErrorLoggerService errors = Mockito.mock(ErrorLoggerService.class);

    @BeforeEach
    void setUp()
    {
        ErrorLogger.setService(this.errors);
    }

    @AfterEach
    void tearDown()
    {
        ErrorLogger.unsetService(this.errors);
    }

    @Test
    void storesAnArcLeavingABoundaryEventUnderThatEvent() throws Exception
    {
        // "And if nobody decides in time, go here." The arc leaves an event stored inside the activity it watches,
        // not a child of the version.
        final NodeBuilder root = richBase();
        timerBoundaryEvent(root);

        final NodeState after = firstSave(root, DEFS_OPEN + PROCESS_OPEN
            + "    <bpmn:userTask id=\"" + TASK_1 + "\" />\n"
            + "    <bpmn:boundaryEvent id=\"deadline\" attachedToRef=\"" + TASK_1 + "\""
            + " cancelActivity=\"true\">\n"
            + "      <bpmn:timerEventDefinition>\n"
            + "        <bpmn:timeDuration>P5D</bpmn:timeDuration>\n"
            + "      </bpmn:timerEventDefinition>\n"
            + "      <bpmn:outgoing>" + FLOW_1 + "</bpmn:outgoing>\n"
            + "    </bpmn:boundaryEvent>\n"
            + "    <bpmn:sequenceFlow id=\"" + FLOW_1 + "\" sourceRef=\"deadline\" targetRef=\"" + END_1
            + "\" />\n"
            + "    <bpmn:endEvent id=\"" + END_1 + "\" />\n"
            + PROCESS_CLOSE + DEFS_CLOSE);

        // The whole version survived the parse, which is the half that was actually broken
        assertTrue(after.getChildNode(TASK_1).exists());
        assertTrue(after.getChildNode(END_1).exists());
        // And the arc hangs off the boundary event, inside the task, not beside it
        final NodeState boundary = after.getChildNode(TASK_1).getChildNode("deadline");
        assertTrue(boundary.exists());
        assertTrue(boundary.getChildNode(FLOW_1).exists(), "the arc belongs to the event it leaves");
        assertEquals(END_1, boundary.getChildNode(FLOW_1).getString("targetRef"));
        assertFalse(after.getChildNode(FLOW_1).exists(), "and not to the version");
    }

    @Test
    void buildsASubtreeFromASystemViewExtension() throws Exception
    {
        // Some of what a flow node holds is a subtree rather than a value: a condition is a cond:SingleCondition
        // with operand children. BPMN's extensionElements is the sanctioned place, and JCR's own System View is
        // the serialization, because it says the node names, the types and the multiplicity outright.
        final NodeState after = firstSave(base(), svCondition("sv:"));

        final NodeState flow = after.getChildNode(START_1).getChildNode(FLOW_1);
        final NodeState condition = flow.getChildNode("cond:condition");
        assertTrue(condition.exists(), "the condition subtree should hang off the arc");
        assertEquals("cond:SingleCondition", condition.getName(PRIMARY_TYPE));
        assertEquals("equals", condition.getString("comparator"));
        assertEquals("cond/SingleCondition", condition.getString("sling:resourceType"));
        // Left out of the diagram, so built from the node type's defaults
        assertEquals("literal", condition.getChildNode("operandB").getString("source"));

        final NodeState operandA = condition.getChildNode("operandA");
        assertEquals("cond:ConditionOperand", operandA.getName(PRIMARY_TYPE));
        assertEquals("variable", operandA.getString("source"));
        assertTrue(operandA.getProperty("value").isArray(), "the operand's value is multiple in the node type");
        assertEquals(List.of("outcome"), operandA.getProperty("value").getValue(Type.STRINGS));
    }

    @Test
    void buildsTheSameSubtreeAfterADiagramEditorHasSavedIt() throws Exception
    {
        // bpmn-moddle writes a saved diagram's attributes back without their prefix: name="..." for sv:name="...".
        final NodeState after = firstSave(base(), svCondition(""));

        final NodeState condition =
            after.getChildNode(START_1).getChildNode(FLOW_1).getChildNode("cond:condition");
        assertEquals("cond:SingleCondition", condition.getName(PRIMARY_TYPE));
        assertEquals("equals", condition.getString("comparator"));
        assertEquals(List.of("outcome"),
            condition.getChildNode("operandA").getProperty("value").getValue(Type.STRINGS));
    }

    @Test
    void skipsASystemViewNodeWithNoName() throws Exception
    {
        // Nameless, so there is nowhere to put it. The flow node it hangs off is still derived: a malformed
        // extension costs its own subtree and nothing else.
        final NodeState after = firstSave(base(), svExtension(
            "        <sv:node xmlns:sv=\"" + SV_NS + "\">\n"
            + "          <sv:property sv:name=\"jcr:primaryType\" sv:type=\"Name\">"
            + "<sv:value>cond:SingleCondition</sv:value></sv:property>\n"
            + "        </sv:node>\n"));

        assertTrue(after.getChildNode(START_1).exists());
        assertEquals(0, after.getChildNode(START_1).getChildNodeCount(1));
        assertStored(after, "extension node declares no name", START_1);
    }

    @Test
    void ignoresASystemViewPropertyWithNoName() throws Exception
    {
        // The node is still built and its other properties still set: one unusable entry is not a reason to lose
        // a condition that otherwise says what it means
        final NodeState after = firstSave(base(), svExtension(
            "        <sv:node sv:name=\"cond:condition\" xmlns:sv=\"" + SV_NS + "\">\n"
            + "          <sv:property sv:name=\"jcr:primaryType\" sv:type=\"Name\">"
            + "<sv:value>cond:SingleCondition</sv:value></sv:property>\n"
            + "          <sv:property><sv:value>nowhere</sv:value></sv:property>\n"
            + "          <sv:property sv:name=\"comparator\"><sv:value>equals</sv:value></sv:property>\n"
            + "        </sv:node>\n"));

        final NodeState condition = after.getChildNode(START_1).getChildNode("cond:condition");
        assertEquals("equals", condition.getString("comparator"));
        assertStored(after, "extension property declares no name", START_1);
    }

    @Test
    void leavesASystemViewPropertyWithNoValueUnset() throws Exception
    {
        final NodeState after = firstSave(base(), svExtension(
            "        <sv:node sv:name=\"cond:condition\" xmlns:sv=\"" + SV_NS + "\">\n"
            + "          <sv:property sv:name=\"jcr:primaryType\" sv:type=\"Name\">"
            + "<sv:value>cond:SingleCondition</sv:value></sv:property>\n"
            + "          <sv:property sv:name=\"comparator\" />\n"
            + "        </sv:node>\n"));

        assertFalse(after.getChildNode(START_1).getChildNode("cond:condition").hasProperty("comparator"));
    }

    @Test
    void storesANameTypedPropertyAsAName() throws Exception
    {
        // Single and multiple alike: a NAME is not a string that happens to look like one, and a condition
        // referring to a node type or a property by name needs the type it was declared with
        final NodeState after = firstSave(base(), svExtension(
            "        <sv:node sv:name=\"cond:condition\" xmlns:sv=\"" + SV_NS + "\">\n"
            + "          <sv:property sv:name=\"jcr:primaryType\" sv:type=\"Name\">"
            + "<sv:value>cond:SingleCondition</sv:value></sv:property>\n"
            + "          <sv:property sv:name=\"one\" sv:type=\"Name\"><sv:value>nt:file</sv:value>"
            + "</sv:property>\n"
            + "          <sv:property sv:name=\"many\" sv:type=\"Name\" sv:multiple=\"true\">"
            + "<sv:value>nt:file</sv:value><sv:value>nt:folder</sv:value></sv:property>\n"
            + "        </sv:node>\n"));

        final NodeState condition = after.getChildNode(START_1).getChildNode("cond:condition");
        assertEquals(Type.NAME, condition.getProperty("one").getType());
        assertEquals("nt:file", condition.getName("one"));
        assertEquals(Type.NAMES, condition.getProperty("many").getType());
        assertEquals(List.of("nt:file", "nt:folder"), condition.getProperty("many").getValue(Type.NAMES));
    }

    @Test
    void skipsASystemViewNodeThatSaysNothingAboutWhatItIs() throws Exception
    {
        // A node with no jcr:primaryType cannot be created at all — Oak needs the type up front — and guessing
        // one would put a node of the wrong kind where the engine expects a condition
        final NodeState after = firstSave(base(), DEFS_OPEN + PROCESS_OPEN
            + "    <bpmn:startEvent id=\"" + START_1 + "\">\n"
            + "      <bpmn:extensionElements>\n"
            + "        <sv:node sv:name=\"cond:condition\" xmlns:sv=\"" + SV_NS + "\">\n"
            + "          <sv:property sv:name=\"comparator\"><sv:value>equals</sv:value></sv:property>\n"
            + "        </sv:node>\n"
            + "      </bpmn:extensionElements>\n"
            + "    </bpmn:startEvent>\n"
            + PROCESS_CLOSE + DEFS_CLOSE);

        assertTrue(after.getChildNode(START_1).exists(), "the flow node itself is still derived");
        assertFalse(after.getChildNode(START_1).getChildNode("cond:condition").exists());
        assertEquals(List.of("extension node declares no primary type (start1, extensionNode=cond:condition)"),
            after.getProperty(PARSE_PROBLEMS).getValue(Type.STRINGS));
    }

    @Test
    void readsTheTypesASystemViewPropertyDeclares() throws Exception
    {
        final NodeState after = firstSave(base(), DEFS_OPEN + PROCESS_OPEN
            + "    <bpmn:startEvent id=\"" + START_1 + "\">\n"
            + "      <bpmn:extensionElements>\n"
            + "        <sv:node sv:name=\"cond:condition\" xmlns:sv=\"" + SV_NS + "\">\n"
            + "          <sv:property sv:name=\"jcr:primaryType\" sv:type=\"Name\">"
            + "<sv:value>cond:ConditionGroup</sv:value></sv:property>\n"
            + "          <sv:property sv:name=\"requireAll\" sv:type=\"Boolean\">"
            + "<sv:value>true</sv:value></sv:property>\n"
            + "          <sv:property sv:name=\"weight\" sv:type=\"Long\"><sv:value>3</sv:value></sv:property>\n"
            + "          <sv:property sv:name=\"ratio\" sv:type=\"Double\">"
            + "<sv:value>1.5</sv:value></sv:property>\n"
            + "          <sv:property sv:name=\"untyped\"><sv:value>plain</sv:value></sv:property>\n"
            + "        </sv:node>\n"
            + "      </bpmn:extensionElements>\n"
            + "    </bpmn:startEvent>\n"
            + PROCESS_CLOSE + DEFS_CLOSE);

        final NodeState condition = after.getChildNode(START_1).getChildNode("cond:condition");
        assertEquals(true, condition.getProperty("requireAll").getValue(Type.BOOLEAN));
        assertEquals(3L, condition.getProperty("weight").getValue(Type.LONG));
        assertEquals(1.5, condition.getProperty("ratio").getValue(Type.DOUBLE));
        // An absent sv:type is a string, so a subtree need not restate the obvious
        assertEquals("plain", condition.getString("untyped"));
    }

    @Test
    void resolvesAMessageEventToTheNameACallerWouldSend() throws Exception
    {
        final NodeState after = firstSave(richBase(), DEFS_OPEN
            + "  <bpmn:message id=\"saveMessage\" name=\"save\" />\n" + PROCESS_OPEN
            + "    <bpmn:startEvent id=\"" + START_1 + "\">\n"
            + "      <bpmn:messageEventDefinition messageRef=\"saveMessage\" />\n"
            + "    </bpmn:startEvent>\n"
            + PROCESS_CLOSE + DEFS_CLOSE);

        assertEquals("save", after.getChildNode(START_1).getString("messageName"));
    }

    @Test
    void leavesAMessageEventUnnamedWhenTheMessageItPointsAtHasNoName() throws Exception
    {
        final NodeState after = firstSave(richBase(), DEFS_OPEN
            + "  <bpmn:message id=\"saveMessage\" />\n" + PROCESS_OPEN
            + "    <bpmn:startEvent id=\"" + START_1 + "\">\n"
            + "      <bpmn:messageEventDefinition messageRef=\"saveMessage\" />\n"
            + "    </bpmn:startEvent>\n"
            + PROCESS_CLOSE + DEFS_CLOSE);

        assertTrue(after.getChildNode(START_1).exists());
        assertNull(after.getChildNode(START_1).getString("messageName"));
        assertFalse(after.hasProperty(PARSE_PROBLEMS));
    }

    @Test
    void leavesAMessageEventPointingAtNoDeclaredMessageUnnamed() throws Exception
    {
        // Every new workflow starts with message events like this, so it is an unfinished draft rather than a fault
        final NodeState after = firstSave(richBase(), DEFS_OPEN
            + "  <bpmn:message id=\"saveMessage\" name=\"save\" />\n" + PROCESS_OPEN
            + "    <bpmn:startEvent id=\"" + START_1 + "\">\n"
            + "      <bpmn:messageEventDefinition messageRef=\"savMessage\" />\n"
            + "    </bpmn:startEvent>\n"
            + PROCESS_CLOSE + DEFS_CLOSE);

        assertNull(after.getChildNode(START_1).getString("messageName"));
        assertFalse(after.hasProperty(PARSE_PROBLEMS));
    }

    @Test
    void readsATimersDurationFromTheElementItIsWrittenIn() throws Exception
    {
        // BPMN puts the duration in the text of a <bpmn:timeDuration> inside the timer definition
        final NodeBuilder root = richBase();
        final NodeBuilder timer = VocabularyFixture.entry(root, "TimerIntermediateCatchEvent",
            "bpmn:intermediateCatchEvent", "wf:IntermediateCatchingEvent", 10)
            .setProperty(XML_CHILD_ELEMENT, "bpmn:timerEventDefinition");
        VocabularyFixture.parameter(timer, "timeDuration", TEXT, 0, 1).setProperty(XML_LOCATION, "bpmnElement")
            .setProperty("xmlPath", "bpmn:timerEventDefinition");

        final NodeState after = firstSave(root, DEFS_OPEN + PROCESS_OPEN
            + "    <bpmn:intermediateCatchEvent id=\"" + TASK_1 + "\">\n"
            + "      <bpmn:timerEventDefinition>\n"
            + "        <bpmn:timeDuration>P5D</bpmn:timeDuration>\n"
            + "      </bpmn:timerEventDefinition>\n"
            + "    </bpmn:intermediateCatchEvent>\n"
            + PROCESS_CLOSE + DEFS_CLOSE);

        assertEquals("P5D", after.getChildNode(TASK_1).getString("timeDuration"));
    }

    @Test
    void carriesAListAcrossAsAMultiValuedProperty() throws Exception
    {
        final NodeBuilder root = base();
        VocabularyFixture.attributeParameter(types(root).getChildNode("UserTask"), "performers", TEXT, 0);

        final NodeState after = firstSave(root, withIapNs()
            + "    <bpmn:userTask id=\"" + TASK_1 + "\" iap:performers=\"approvers, @creator\" />\n"
            + PROCESS_CLOSE + DEFS_CLOSE);

        final PropertyState performers = after.getChildNode(TASK_1).getProperty("performers");
        assertTrue(performers.isArray(), "declared multiple in the node type, so it has to arrive as an array");
        assertEquals(List.of("approvers", "@creator"), performers.getValue(Type.STRINGS));
    }

    @Test
    void readsASingleValuedParameterAsOneValueEvenWhenItLooksLikeAList() throws Exception
    {
        final NodeBuilder root = base();
        VocabularyFixture.attributeParameter(types(root).getChildNode("UserTask"), "colour", TEXT, 1);

        final NodeState after = firstSave(root, withIapNs()
            + "    <bpmn:userTask id=\"" + TASK_1 + "\" iap:colour=\"a, b\" />\n"
            + PROCESS_CLOSE + DEFS_CLOSE);

        final PropertyState colour = after.getChildNode(TASK_1).getProperty("colour");
        assertFalse(colour.isArray());
        assertEquals("a, b", colour.getValue(Type.STRING));
    }

    @Test
    void dropsTheEmptyEntriesOfAList() throws Exception
    {
        final NodeBuilder root = base();
        VocabularyFixture.attributeParameter(types(root).getChildNode("UserTask"), "performers", TEXT, 0);

        final NodeState after = firstSave(root, withIapNs()
            + "    <bpmn:userTask id=\"" + TASK_1 + "\" iap:performers=\"approvers,,\" />\n"
            + PROCESS_CLOSE + DEFS_CLOSE);

        assertEquals(List.of("approvers"), after.getChildNode(TASK_1).getProperty("performers")
            .getValue(Type.STRINGS));
    }

    @Test
    void carriesAnAttributeParameterAcrossByNamespace() throws Exception
    {
        // BPMN says nothing about which code a service task runs, so `handler` arrives as an extension attribute.
        // The vocabulary names it by namespace, which is what this proves lands.
        final NodeState after = firstSave(genericServiceTask(), withIapNs()
            + "    <bpmn:serviceTask id=\"" + TASK_1 + "\" iap:handler=\"checkBudget\" />\n"
            + PROCESS_CLOSE + DEFS_CLOSE);

        assertEquals("checkBudget", after.getChildNode(TASK_1).getString(HANDLER));
    }

    @Test
    void carriesItAcrossWhateverPrefixTheFileChose() throws Exception
    {
        // A prefix-matched lookup would miss this attribute when the editor renormalises `iap:` on save.
        final NodeState after = firstSave(genericServiceTask(), DEFS_OPEN.replace("<bpmn:definitions",
            "<bpmn:definitions xmlns:ns7=\"" + IAP_NS + "\"") + PROCESS_OPEN
            + "    <bpmn:serviceTask id=\"" + TASK_1 + "\" ns7:handler=\"checkBudget\" />\n"
            + PROCESS_CLOSE + DEFS_CLOSE);

        assertEquals("checkBudget", after.getChildNode(TASK_1).getString(HANDLER));
    }

    @Test
    void storesEachValueInTheTypeItWasDeclaredWith() throws Exception
    {
        final NodeBuilder root = base();
        final NodeBuilder type = VocabularyFixture.handler(root, "Escalate", "escalate");
        VocabularyFixture.parameter(type, "urgent", "boolean", 0, 1);
        VocabularyFixture.parameter(type, "retries", "long", 0, 1);
        VocabularyFixture.parameter(type, "levels", "long", 0, 0);

        final NodeState after = firstSave(root, withIapNs()
            + serviceTask(TASK_1, "<iap:escalate urgent=\"true\" retries=\"3\">"
                + "<iap:levels>1</iap:levels><iap:levels>2</iap:levels></iap:escalate>")
            + PROCESS_CLOSE + DEFS_CLOSE);

        final NodeState task = after.getChildNode(TASK_1);
        assertEquals(true, task.getProperty("urgent").getValue(Type.BOOLEAN));
        assertEquals(3L, task.getProperty("retries").getValue(Type.LONG));
        assertEquals(List.of(1L, 2L), task.getProperty("levels").getValue(Type.LONGS));
    }

    @Test
    void letsTheEntrysFixedPropertiesWinOverAParameter() throws Exception
    {
        final NodeBuilder root = base();
        final NodeBuilder type = VocabularyFixture.handler(root, "Notify", "notify");
        type.setProperty("jcrProperties", "{\"handler\": \"notify\"}");
        VocabularyFixture.attributeParameter(type, HANDLER, TEXT, 1);

        final NodeState after = firstSave(root, withIapNs()
            + "    <bpmn:serviceTask id=\"" + TASK_1 + "\" iap:handler=\"somethingElse\">\n"
            + "      <bpmn:extensionElements><iap:notify/></bpmn:extensionElements>\n"
            + "    </bpmn:serviceTask>\n"
            + PROCESS_CLOSE + DEFS_CLOSE);

        assertEquals("notify", after.getChildNode(TASK_1).getString(HANDLER));
    }

    @Test
    void prefersTheEntryWhoseExtensionElementTheTaskCarries() throws Exception
    {
        // The task also carries an extension element that no entry names.
        final NodeBuilder root = genericServiceTask();
        final NodeBuilder notify = VocabularyFixture.handler(root, "Notify", "notify");
        VocabularyFixture.parameter(notify, "urgency", TEXT, 0, 1);

        final NodeState after = firstSave(root, withIapNs()
            + serviceTask("typed", "<iap:notify urgency=\"immediate\"/>")
            + "    <bpmn:serviceTask id=\"other\" iap:handler=\"checkBudget\">\n"
            + "      <bpmn:extensionElements><iap:audit/></bpmn:extensionElements>\n"
            + "    </bpmn:serviceTask>\n"
            + "    <bpmn:serviceTask id=\"bare\" iap:handler=\"checkBudget\" />\n"
            + PROCESS_CLOSE + DEFS_CLOSE);

        assertEquals(VocabularyFixture.id("Notify"),
            after.getChildNode("typed").getProperty(FLOW_NODE_TYPE).getValue(Type.REFERENCE));
        assertEquals("immediate", after.getChildNode("typed").getString("urgency"));
        assertEquals(VocabularyFixture.id(SERVICE_TASK),
            after.getChildNode("other").getProperty(FLOW_NODE_TYPE).getValue(Type.REFERENCE));
        assertEquals("checkBudget", after.getChildNode("other").getString(HANDLER));
        assertEquals(VocabularyFixture.id(SERVICE_TASK),
            after.getChildNode("bare").getProperty(FLOW_NODE_TYPE).getValue(Type.REFERENCE));
        assertEquals("checkBudget", after.getChildNode("bare").getString(HANDLER));
    }

    @Test
    void leavesAloneAVersionWhoseDiagramDoesNotOwnItsFlowNodes() throws Exception
    {
        final NodeBuilder root = base();
        version(root).setProperty(AUTHORITATIVE, false);
        final NodeBuilder authored = version(root).child(TASK_1);
        authored.setProperty(PRIMARY_TYPE, "wf:Activity", Type.NAME);
        authored.setProperty(HANDLER, "checkBudget");

        final NodeState after = firstSave(root, DEFS_OPEN + PROCESS_OPEN
            + "    <bpmn:userTask id=\"" + TASK_1 + "\" name=\"Decide\" />\n"
            + PROCESS_CLOSE + DEFS_CLOSE);

        assertEquals("checkBudget", after.getChildNode(TASK_1).getString(HANDLER));
        assertFalse(after.hasProperty(HASH_PROPERTY),
            "a version it did not parse should carry no record of a parse");
    }

    @Test
    void treatsASilentVersionAsOwnedByItsDiagram() throws Exception
    {
        final NodeBuilder root = base();

        final NodeState after = firstSave(root, DEFS_OPEN + PROCESS_OPEN
            + "    <bpmn:startEvent id=\"" + START_1 + "\" />\n"
            + PROCESS_CLOSE + DEFS_CLOSE);

        assertTrue(after.getChildNode(START_1).exists());
    }

    @Test
    void keepsTheFlowNodesOfANonAuthoritativeVersionWhenItsDiagramGoesAway() throws Exception
    {
        final NodeBuilder root = base();
        version(root).setProperty(AUTHORITATIVE, false);
        setBpmnXml(root, DEFS_OPEN + PROCESS_OPEN
            + "    <bpmn:startEvent id=\"" + START_1 + "\" />\n" + PROCESS_CLOSE + DEFS_CLOSE);
        final NodeBuilder authored = version(root).child(TASK_1);
        authored.setProperty(PRIMARY_TYPE, "wf:Activity", Type.NAME);
        authored.setProperty(HANDLER, "checkBudget");

        final NodeState before = root.getNodeState();
        final NodeBuilder after = before.builder();
        descend(after, WORKFLOWS_PATH, DEFINITION_NAME, VERSION_NAME).getChildNode(BPMN_XML).remove();

        assertEquals("checkBudget",
            version(process(before, after)).getChildNode(TASK_1).getString(HANDLER));
    }

    /** A lone start event whose {@code extensionElements} holds exactly {@code body}. */
    private String svExtension(final String body)
    {
        return DEFS_OPEN + PROCESS_OPEN
            + "    <bpmn:startEvent id=\"" + START_1 + "\">\n"
            + "      <bpmn:extensionElements>\n"
            + body
            + "      </bpmn:extensionElements>\n"
            + "    </bpmn:startEvent>\n"
            + PROCESS_CLOSE + DEFS_CLOSE;
    }

    /**
     * A start event whose outgoing arc carries a condition as JCR System View, with {@code prefix} either
     * {@code "sv:"} as a document is authored or {@code ""} as a diagram editor writes it back.
     */
    private String svCondition(final String prefix)
    {
        return DEFS_OPEN + PROCESS_OPEN
            + "    <bpmn:startEvent id=\"" + START_1 + "\">\n"
            + "      <bpmn:outgoing>" + FLOW_1 + "</bpmn:outgoing>\n"
            + "    </bpmn:startEvent>\n"
            + "    <bpmn:sequenceFlow id=\"" + FLOW_1 + "\" sourceRef=\"" + START_1 + "\" targetRef=\""
            + END_1 + "\">\n"
            + "      <bpmn:extensionElements>\n"
            + "        <sv:node " + prefix + "name=\"cond:condition\" xmlns:sv=\"" + SV_NS + "\">\n"
            + "          <sv:property " + prefix + "name=\"jcr:primaryType\" " + prefix + "type=\"Name\">"
            + "<sv:value>cond:SingleCondition</sv:value></sv:property>\n"
            + "          <sv:property " + prefix + "name=\"comparator\"><sv:value>equals</sv:value>"
            + "</sv:property>\n"
            + "          <sv:node " + prefix + "name=\"operandA\">\n"
            + "            <sv:property " + prefix + "name=\"jcr:primaryType\" " + prefix + "type=\"Name\">"
            + "<sv:value>cond:ConditionOperand</sv:value></sv:property>\n"
            + "            <sv:property " + prefix + "name=\"source\"><sv:value>variable</sv:value>"
            + "</sv:property>\n"
            + "            <sv:property " + prefix + "name=\"value\" " + prefix + "multiple=\"true\">"
            + "<sv:value>outcome</sv:value></sv:property>\n"
            + "          </sv:node>\n"
            + "        </sv:node>\n"
            + "      </bpmn:extensionElements>\n"
            + "    </bpmn:sequenceFlow>\n"
            + "    <bpmn:endEvent id=\"" + END_1 + "\" />\n"
            + PROCESS_CLOSE + DEFS_CLOSE;
    }

    /** The opening of a document declaring the IAP extension namespace, up to and including its process. */
    private String withIapNs()
    {
        return DEFS_OPEN_IAP + PROCESS_OPEN;
    }

    private NodeBuilder base()
    {
        final NodeBuilder root = VocabularyFixture.repository();

        // The editor identifies a homepage by this declared childNodeType, which wf:WorkflowsHomepage and
        // wf:SystemWorkflowsHomepage both autocreate and protect.
        homepage(root, WORKFLOWS_PATH);

        VocabularyFixture.entry(root, "StartEvent", "bpmn:startEvent", "wf:StartEvent", 0);
        VocabularyFixture.entry(root, "UserTask", "bpmn:userTask", ACTIVITY, 0);
        VocabularyFixture.entry(root, "EndEvent", "bpmn:endEvent", "wf:EndEvent", 0);
        VocabularyFixture.entry(root, "SequenceFlow", "bpmn:sequenceFlow", "wf:SequenceFlow", 0);

        descend(root, WORKFLOWS_PATH, DEFINITION_NAME).setProperty(PRIMARY_TYPE, "wf:WorkflowDefinition", Type.NAME);
        final NodeBuilder version = version(root);
        version.setProperty(PRIMARY_TYPE, "wf:WorkflowVersion", Type.NAME);
        version.setProperty("version", VERSION_NAME);

        return root;
    }

    /**
     * Builds on {@link #base()} with the extra {@code wf:FlowNodeType} candidates and property mappings exercised
     * by {@link #RICH_XML}.
     */
    private NodeBuilder richBase()
    {
        final NodeBuilder root = base();
        final NodeBuilder types = root.child("WorkflowTypes");
        VocabularyFixture.entry(root, "MessageStartEvent", "bpmn:startEvent", "wf:StartEvent", 10)
            .setProperty(XML_CHILD_ELEMENT, "bpmn:messageEventDefinition");
        VocabularyFixture.entry(root, "MessageIntermediateCatchEvent", "bpmn:intermediateCatchEvent",
            "wf:IntermediateCatchingEvent", 10).setProperty(XML_CHILD_ELEMENT, "bpmn:messageEventDefinition");
        // Collected but never matched by any element in RICH_XML: exercises an xmlElement with no namespace
        // prefix, and a candidate with no configured priority at all.
        final NodeBuilder incomplete = types.child("Incomplete");
        incomplete.setProperty(PRIMARY_TYPE, "wf:FlowNodeType", Type.NAME);
        incomplete.setProperty("xmlElement", "gateway");

        final NodeBuilder userTask = types.getChildNode("UserTask");
        // The shipped vocabulary stores jcrProperties as JSON, so that is what the parser has to read: quoted keys,
        // and values whose JSON type decides the JCR type rather than the shape of their text.
        userTask.setProperty("jcrProperties",
            "{\"catching\": true, \"weight\": 3, \"ratio\": 1.5, \"label\": \"ok\", \"code\": \"007\","
                + " \"cancelled\": false, \"unset\": null}");
        VocabularyFixture.attributeParameter(userTask, "priority", TEXT, 1);
        VocabularyFixture.attributeParameter(userTask, "asynchronous", "boolean", 1);
        // A parameter the element does not carry, which writes nothing
        VocabularyFixture.attributeParameter(userTask, "missingAttr", TEXT, 1);
        types.getChildNode("EndEvent").setProperty("jcrProperties", "{}");
        return root;
    }

    /** The timer boundary event entry, matched by the timer definition it carries. */
    private NodeBuilder timerBoundaryEvent(final NodeBuilder root)
    {
        return VocabularyFixture.entry(root, "TimerBoundaryEvent", "bpmn:boundaryEvent", "wf:IntermediateCatchingEvent",
            10).setProperty(XML_CHILD_ELEMENT, "bpmn:timerEventDefinition");
    }

    /** {@link #base()} plus the generic service task entry, whose one parameter is the handler attribute. */
    private NodeBuilder genericServiceTask()
    {
        final NodeBuilder root = base();
        final NodeBuilder type = VocabularyFixture.entry(root, SERVICE_TASK, "bpmn:serviceTask", ACTIVITY, 0);
        VocabularyFixture.attributeParameter(type, HANDLER, TEXT, 1);
        return root;
    }

    /** A service task written with one extension element, {@code extension}, which picks its entry. */
    private String serviceTask(final String id, final String extension)
    {
        return "    <bpmn:serviceTask id=\"" + id + "\">\n"
            + "      <bpmn:extensionElements>\n"
            + "        " + extension + "\n"
            + "      </bpmn:extensionElements>\n"
            + "    </bpmn:serviceTask>\n";
    }

    /** The vocabulary root, where every {@code wf:FlowNodeType} entry a test declares lives. */
    private NodeBuilder types(final NodeBuilder root)
    {
        return root.child(WORKFLOW_TYPES);
    }

    private NodeBuilder bpmnContent(final NodeBuilder root)
    {
        final NodeBuilder file = version(root).child(BPMN_XML);
        file.setProperty(PRIMARY_TYPE, "nt:file", Type.NAME);
        final NodeBuilder content = file.child(JCR_CONTENT);
        content.setProperty(PRIMARY_TYPE, "nt:resource", Type.NAME);
        return content;
    }

    private void setBpmnXml(final NodeBuilder root, final String xml)
    {
        final NodeBuilder content = bpmnContent(root);
        content.setProperty(JCR_DATA, xml);
        // An unrelated sibling property under jcr:content, to exercise the editor ignoring anything that isn't
        // jcr:data itself.
        content.setProperty("jcr:mimeType", "application/xml");
    }

    private NodeBuilder version(final NodeBuilder root)
    {
        return descend(root, WORKFLOWS_PATH, DEFINITION_NAME, VERSION_NAME);
    }

    private NodeState version(final NodeState root)
    {
        return descend(root, WORKFLOWS_PATH, DEFINITION_NAME, VERSION_NAME);
    }

    /**
     * Declares a root child to be a homepage holding workflow definitions.
     *
     * @param root the repository root builder
     * @param name the homepage's node name
     * @return the homepage builder
     */
    private NodeBuilder homepage(final NodeBuilder root, final String name)
    {
        return root.child(name).setProperty("childNodeType", "wf:WorkflowDefinition");
    }

    private NodeBuilder descend(final NodeBuilder root, final String... names)
    {
        NodeBuilder current = root;
        for (final String name : names) {
            current = current.child(name);
        }
        return current;
    }

    private NodeState descend(final NodeState root, final String... names)
    {
        NodeState current = root;
        for (final String name : names) {
            current = current.getChildNode(name);
        }
        return current;
    }

    private NodeState process(final NodeState before, final NodeBuilder after) throws CommitFailedException
    {
        return process(before, after, CommitInfo.EMPTY);
    }

    private NodeState process(final NodeState before, final NodeBuilder after, final CommitInfo info)
        throws CommitFailedException
    {
        final EditorHook hook = new EditorHook(new BpmnXmlSyncEditorProvider(NodeTypesFixture.registries()));
        return hook.processCommit(before, after.getNodeState(), info);
    }

    /** The node types of a state, failing to read any default value they register. */
    private static NodeTypeRegistry withUnreadableDefaults(final NodeState root) throws RepositoryException
    {
        final NodeTypeRegistry nodeTypes = Mockito.spy(NodeTypesFixture.nodeTypesOf(root));
        Mockito.doThrow(new RepositoryException("unreadable")).when(nodeTypes)
            .autoCreateItems(Mockito.any(), Mockito.any(), Mockito.any());
        return nodeTypes;
    }

    /** The bytes of a blob the store has lost. */
    private static final class UnreadableStream extends InputStream
    {
        @Override
        public int read() throws IOException
        {
            throw new IOException("gone");
        }
    }

    private static String sha256(final String input)
    {
        return DigestUtils.sha256Hex(input.getBytes(StandardCharsets.UTF_8));
    }

    private NodeBuilder withBpmnXml(final String xml)
    {
        final NodeBuilder root = base();
        setBpmnXml(root, xml);
        return root;
    }

    /** Saves {@code xml} onto a freshly built {@code base}, and returns the resulting version node state. */
    private NodeState firstSave(final NodeBuilder base, final String xml) throws CommitFailedException
    {
        final NodeState before = base.getNodeState();
        final NodeBuilder after = before.builder();
        setBpmnXml(after, xml);
        return version(process(before, after));
    }

    private NodeState firstSave(final String xml) throws CommitFailedException
    {
        return firstSave(base(), xml);
    }

    private NodeState bumpRevision(final NodeState before) throws CommitFailedException
    {
        final NodeBuilder after = before.builder();
        version(after).setProperty(REVISION, UUID.randomUUID().toString());
        return version(process(before, after));
    }

    @Test
    void aRevisionBumpParsesADiagramSavedBeforeTheEditorRan() throws Exception
    {
        final NodeState version = bumpRevision(withBpmnXml(START_EVENT_XML).getNodeState());

        assertEquals(sha256(START_EVENT_XML), version.getProperty(HASH_PROPERTY).getValue(Type.STRING));
        assertTrue(version.getChildNode(START_1).exists());
    }

    @Test
    void aRevisionBumpLeavesACurrentParseAlone() throws Exception
    {
        final NodeBuilder synced = process(EmptyNodeState.EMPTY_NODE, withBpmnXml(START_EVENT_XML)).builder();
        // A reparse would clear this
        version(synced).child(BARE_FLOW_NODE).setProperty(PRIMARY_TYPE, "wf:FlowNode", Type.NAME);

        final NodeState version = bumpRevision(synced.getNodeState());

        assertTrue(version.getChildNode(BARE_FLOW_NODE).exists());
        assertTrue(version.getChildNode(START_1).exists());
    }

    @Test
    void aRevisionBumpLeavesANonAuthoritativeVersionAlone() throws Exception
    {
        final NodeBuilder root = withBpmnXml(START_EVENT_XML);
        version(root).setProperty(AUTHORITATIVE, false);

        final NodeState version = bumpRevision(root.getNodeState());

        assertFalse(version.hasProperty(HASH_PROPERTY));
        assertFalse(version.getChildNode(START_1).exists());
    }

    @Test
    void aRevisionBumpWithNoDiagramToReadDoesNothing() throws Exception
    {
        for (final NodeBuilder root : List.of(base(), withBpmnXml(""))) {
            final NodeState version = bumpRevision(root.getNodeState());

            assertFalse(version.hasProperty(HASH_PROPERTY));
            assertFalse(version.hasProperty(PARSE_PROBLEMS));
        }
    }

    @Test
    void newBytesAndARevisionBumpInOneCommitParseTheNewBytes() throws Exception
    {
        final NodeState synced = process(EmptyNodeState.EMPTY_NODE, withBpmnXml(START_EVENT_XML));
        final NodeBuilder after = synced.builder();
        setBpmnXml(after, REPARSED_XML);
        version(after).setProperty(REVISION, "r1");

        final NodeState version = version(process(synced, after));

        assertEquals(sha256(REPARSED_XML), version.getProperty(HASH_PROPERTY).getValue(Type.STRING));
        assertTrue(version.getChildNode(ONLY_START).exists());
        assertFalse(version.getChildNode(START_1).exists());
    }

    @Test
    void newBytesAndARevisionBumpInOneCommitParseOnce() throws Exception
    {
        // A failed parse leaves no hash, so only the once-per-commit claim stops the second trigger reparsing
        final NodeState synced = process(EmptyNodeState.EMPTY_NODE, withBpmnXml(START_EVENT_XML));
        final NodeBuilder after = synced.builder();
        setBpmnXml(after, "<not-well-formed");
        version(after).setProperty(REVISION, "r1");

        process(synced, after);

        Mockito.verify(this.errors, Mockito.times(1)).logError(Mockito.any(), Mockito.any());
    }

    @Test
    void parsesNewBpmnXmlIntoFlowNodes() throws Exception
    {
        final NodeState version = firstSave(START_EVENT_XML);

        assertEquals(sha256(START_EVENT_XML), version.getProperty(HASH_PROPERTY).getValue(Type.STRING));

        final NodeState start = version.getChildNode(START_1);
        assertTrue(start.exists());
        assertEquals("wf:StartEvent", start.getProperty(PRIMARY_TYPE).getValue(Type.NAME));
        assertEquals("start1", start.getProperty("elementId").getValue(Type.STRING));
        assertEquals("Start", start.getProperty("label").getValue(Type.STRING));
        assertEquals(VocabularyFixture.id("StartEvent"), start.getProperty(FLOW_NODE_TYPE).getValue(Type.REFERENCE));

        final NodeState task = version.getChildNode(TASK_1);
        assertTrue(task.exists());
        assertEquals("wf:Activity", task.getProperty(PRIMARY_TYPE).getValue(Type.NAME));
        assertEquals(VocabularyFixture.id("UserTask"), task.getProperty(FLOW_NODE_TYPE).getValue(Type.REFERENCE));

        final NodeState end = version.getChildNode(END_1);
        assertTrue(end.exists());
        assertEquals("wf:EndEvent", end.getProperty(PRIMARY_TYPE).getValue(Type.NAME));

        final NodeState flow1 = start.getChildNode(FLOW_1);
        assertTrue(flow1.exists());
        assertEquals("wf:SequenceFlow", flow1.getProperty(PRIMARY_TYPE).getValue(Type.NAME));
        assertEquals("task1", flow1.getProperty("targetRef").getValue(Type.STRING));

        final NodeState flow2 = task.getChildNode(FLOW_2);
        assertTrue(flow2.exists());
        assertEquals("end1", flow2.getProperty("targetRef").getValue(Type.STRING));
    }

    @Test
    void parsedFlowNodesAndSequenceFlowsGetSystemProperties() throws Exception
    {
        final NodeState before = base().getNodeState();
        final NodeBuilder after = before.builder();
        setBpmnXml(after, START_EVENT_XML);

        final NodeState result = process(before, after, new CommitInfo("session1", "alice"));
        final NodeState start = version(result).getChildNode(START_1);

        assertTrue(start.hasProperty("jcr:created"));
        assertEquals("alice", start.getProperty("jcr:createdBy").getValue(Type.STRING));
        assertEquals("wf/StartEvent", start.getProperty("sling:resourceType").getValue(Type.STRING));
        assertEquals("wf/Event", start.getProperty(RESOURCE_SUPER_TYPE).getValue(Type.STRING));

        final NodeState flow1 = start.getChildNode(FLOW_1);
        assertTrue(flow1.hasProperty("jcr:created"));
        assertEquals("alice", flow1.getProperty("jcr:createdBy").getValue(Type.STRING));
        assertEquals("wf/SequenceFlow", flow1.getProperty("sling:resourceType").getValue(Type.STRING));
        assertEquals("data/EntityPart", flow1.getProperty(RESOURCE_SUPER_TYPE).getValue(Type.STRING));

        // One timestamp for the whole batch, so that the nodes of a single parse cannot be told apart by age.
        assertEquals(start.getProperty("jcr:created").getValue(Type.DATE),
            flow1.getProperty("jcr:created").getValue(Type.DATE));
    }

    @Test
    void parsedFlowNodesFallBackToOakUnknownCreatedByWithNoCommitUser() throws Exception
    {
        final NodeState start = firstSave(START_EVENT_XML).getChildNode(START_1);

        assertEquals(CommitInfo.OAK_UNKNOWN, start.getProperty("jcr:createdBy").getValue(Type.STRING));
    }

    @Test
    void resavingIdenticalBpmnXmlIsANoOp() throws Exception
    {
        final NodeState synced = process(EmptyNodeState.EMPTY_NODE, withBpmnXml(START_EVENT_XML));

        final NodeBuilder after = synced.builder();
        setBpmnXml(after, START_EVENT_XML);

        final NodeState result = process(synced, after);
        assertEquals(version(synced), version(result));
    }

    @Test
    void commitsThatLeaveTheWorkflowsTreeAloneChangeNothing() throws Exception
    {
        final NodeState synced = process(EmptyNodeState.EMPTY_NODE, withBpmnXml(START_EVENT_XML));

        final NodeBuilder after = synced.builder();
        after.child("Elsewhere").setProperty("touched", true);

        final NodeState result = process(synced, after);
        assertTrue(result.getChildNode("Elsewhere").hasProperty("touched"));
        assertEquals(version(synced), version(result));
    }

    @Test
    void unrelatedSiblingAdditionsDoNotTriggerReparse() throws Exception
    {
        final NodeState synced = process(EmptyNodeState.EMPTY_NODE, withBpmnXml(START_EVENT_XML));

        final NodeBuilder after = synced.builder();
        // Exercise the editor's descent into unrelated siblings at every stage: none of these should ever
        // trigger a reparse, and the JCR_CONTENT-stage editor has no children of interest at all.
        version(after).child("extraFlowNode");
        version(after).getChildNode(BPMN_XML).child("extraUnderFile");
        version(after).getChildNode(BPMN_XML).getChildNode(JCR_CONTENT).child("extraUnderContent");

        final NodeState result = process(synced, after);
        final NodeState before = version(synced);
        final NodeState afterState = version(result);
        assertEquals(before.getProperty(HASH_PROPERTY).getValue(Type.STRING),
            afterState.getProperty(HASH_PROPERTY).getValue(Type.STRING));
        assertTrue(afterState.getChildNode(START_1).exists());
        assertTrue(afterState.getChildNode("extraFlowNode").exists());
    }

    @Test
    void malformedBpmnXmlLeavesPreviousFlowNodesAndStoresItsHash() throws Exception
    {
        final NodeState synced = process(EmptyNodeState.EMPTY_NODE, withBpmnXml(START_EVENT_XML));

        final NodeBuilder after = synced.builder();
        setBpmnXml(after, "<not-well-formed");

        final NodeState result = process(synced, after);
        final NodeState version = version(result);

        assertEquals(sha256("<not-well-formed"), version.getProperty(HASH_PROPERTY).getValue(Type.STRING));
        assertEquals(List.of(), version.getProperty(ELEMENTS_PROPERTY).getValue(Type.STRINGS));
        assertEquals(List.of(), version.getProperty(VOCABULARY_PROPERTY).getValue(Type.STRINGS));
        assertTrue(version.getChildNode(START_1).exists());
        assertTrue(version.getChildNode(TASK_1).exists());
        assertTrue(version.getChildNode(END_1).exists());
    }

    @Test
    void nodeTypesThatCannotGiveADefaultFailTheParseAndKeepTheCommit() throws Exception
    {
        final NodeTypeRegistries unreadable = Mockito.mock(NodeTypeRegistries.class);
        Mockito.when(unreadable.of(Mockito.any())).thenAnswer(call -> withUnreadableDefaults(call.getArgument(0)));

        final NodeState result = new EditorHook(new BpmnXmlSyncEditorProvider(unreadable))
            .processCommit(EmptyNodeState.EMPTY_NODE, withBpmnXml(START_EVENT_XML).getNodeState(), CommitInfo.EMPTY);
        final NodeState version = version(result);

        assertTrue(version.hasProperty(PARSE_PROBLEMS));
        assertFalse(version.hasProperty(HASH_PROPERTY), "the diagram will not be parsed again");
        assertTrue(version.hasProperty(ELEMENTS_PROPERTY), "nothing says that a parse ran");
    }

    @Test
    void aRevisionBumpLeavesADiagramThatFailedToParseAlone() throws Exception
    {
        final NodeState failed = process(EmptyNodeState.EMPTY_NODE, withBpmnXml("<not-well-formed"));
        final NodeBuilder after = failed.builder();
        version(after).removeProperty(PARSE_PROBLEMS);

        final NodeState version = bumpRevision(process(failed, after));

        assertFalse(version.hasProperty(PARSE_PROBLEMS), "the diagram was parsed again");
    }

    @Test
    void bytesThatCannotBeReadLeaveNoHash() throws Exception
    {
        final Blob blob = Mockito.mock(Blob.class);
        Mockito.when(blob.length()).thenReturn(1L);
        Mockito.when(blob.getNewStream()).thenAnswer(call -> new UnreadableStream());
        final NodeBuilder root = base();
        version(root).setProperty(HASH_PROPERTY, "stale");
        bpmnContent(root).setProperty(JCR_DATA, blob, Type.BINARY);

        final NodeState version = version(process(EmptyNodeState.EMPTY_NODE, root));

        assertFalse(version.hasProperty(HASH_PROPERTY));
        assertTrue(version.hasProperty(PARSE_PROBLEMS));
    }

    /**
     * A {@code bpmn.xml} is content anyone who may edit a workflow can write, so a DOCTYPE must never be honoured:
     * an external one would have the server fetch a URL of the author's choosing, with no timeout, from inside the
     * commit. The document is rejected outright instead, which the editor treats like any other malformed source.
     */
    @Test
    void bpmnXmlDeclaringADoctypeIsRejectedWithoutFetchingIt() throws Exception
    {
        final NodeState synced = process(EmptyNodeState.EMPTY_NODE, withBpmnXml(START_EVENT_XML));

        final NodeBuilder after = synced.builder();
        setBpmnXml(after,
            "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
            + "<!DOCTYPE bpmn:definitions SYSTEM \"http://127.0.0.1:1/never-fetched.dtd\">\n"
            + START_EVENT_XML.substring(START_EVENT_XML.indexOf("<bpmn:definitions")));

        final NodeState version = version(process(synced, after));
        assertTrue(version.hasProperty(PARSE_PROBLEMS));
        assertTrue(version.getChildNode(START_1).exists());
    }

    /**
     * In a real repository {@code jcr:data} is a binary, whose bytes may start with a UTF-8 byte order mark. Reading
     * them as a string first and handing the parser characters makes that mark "content in prolog" and the whole
     * diagram unparseable, so the bytes go to the parser untouched.
     */
    @Test
    void bpmnXmlWithAByteOrderMarkIsParsed() throws Exception
    {
        final String withBom = "﻿" + START_EVENT_XML;
        final NodeState version = firstSave(withBom);

        assertEquals(sha256(withBom), version.getProperty(HASH_PROPERTY).getValue(Type.STRING));
        assertTrue(version.getChildNode(START_1).exists());
    }

    @Test
    void unrelatedPropertyChangeDoesNotTriggerReparse() throws Exception
    {
        final NodeState synced = process(EmptyNodeState.EMPTY_NODE, withBpmnXml(START_EVENT_XML));

        final NodeBuilder after = synced.builder();
        version(after).setProperty("description", "Updated description");

        final NodeState result = process(synced, after);

        final NodeState before = version(synced);
        final NodeState afterState = version(result);
        assertEquals(before.getProperty(HASH_PROPERTY).getValue(Type.STRING),
            afterState.getProperty(HASH_PROPERTY).getValue(Type.STRING));
        assertTrue(afterState.getChildNode(START_1).exists());
        assertFalse(before.hasProperty("description"));
        assertTrue(afterState.hasProperty("description"));
    }

    @Test
    void emptyBpmnXmlIsIgnored() throws Exception
    {
        final NodeState version = firstSave("");

        assertFalse(version.hasProperty(HASH_PROPERTY));
        assertFalse(version.getChildNode(START_1).exists());
    }

    @Test
    void alreadyParsedHashSkipsReparseEvenOnFirstSave() throws Exception
    {
        final NodeState before = base().getNodeState();
        final NodeBuilder after = before.builder();
        version(after).setProperty(HASH_PROPERTY, sha256(START_EVENT_XML));
        setBpmnXml(after, START_EVENT_XML);

        final NodeState result = process(before, after);
        final NodeState version = version(result);

        assertFalse(version.getChildNode(START_1).exists());
    }

    @Test
    void reparsingRemovesFlowNodesThatNoLongerExist() throws Exception
    {
        final NodeState synced = process(EmptyNodeState.EMPTY_NODE, withBpmnXml(START_EVENT_XML));

        final NodeBuilder after = synced.builder();
        setBpmnXml(after, REPARSED_XML);

        final NodeState result = process(synced, after);
        final NodeState version = version(result);

        assertFalse(version.getChildNode(START_1).exists());
        assertFalse(version.getChildNode(TASK_1).exists());
        assertFalse(version.getChildNode(END_1).exists());
        assertTrue(version.getChildNode(ONLY_START).exists());
        // The source file is not a flow node, so clearing must leave it alone.
        assertTrue(version.getChildNode(BPMN_XML).exists());
    }

    @Test
    void deletingBpmnXmlClearsFlowNodesAndParsedHash() throws Exception
    {
        final NodeState synced = process(EmptyNodeState.EMPTY_NODE, withBpmnXml(START_EVENT_XML));

        final NodeBuilder after = synced.builder();
        version(after).getChildNode(BPMN_XML).remove();

        final NodeState result = process(synced, after);
        final NodeState version = version(result);

        assertFalse(version.hasProperty(HASH_PROPERTY));
        assertFalse(version.hasProperty(ELEMENTS_PROPERTY));
        assertFalse(version.hasProperty(VOCABULARY_PROPERTY));
        assertFalse(version.getChildNode(BPMN_XML).exists());
        assertFalse(version.getChildNode(START_1).exists());
        assertFalse(version.getChildNode(TASK_1).exists());
        assertFalse(version.getChildNode(END_1).exists());
    }

    /**
     * The source can also disappear without the file node going with it: the content node holding the bytes may be
     * removed, or the bytes themselves. Either way the derived graph describes something that no longer exists, and
     * leaving the hash behind would make re-uploading the original content a no-op.
     */
    @Test
    void deletingTheContentNodeClearsFlowNodesAndParsedHash() throws Exception
    {
        final NodeState synced = process(EmptyNodeState.EMPTY_NODE, withBpmnXml(START_EVENT_XML));

        final NodeBuilder after = synced.builder();
        version(after).getChildNode(BPMN_XML).getChildNode(JCR_CONTENT).remove();
        // A version child other than bpmn.xml going away says nothing about the diagram, so it clears nothing.
        version(after).child("unrelated").setProperty("x", 1L);
        final NodeState withUnrelated = process(synced, after);

        final NodeBuilder second = withUnrelated.builder();
        version(second).getChildNode("unrelated").remove();

        final NodeState version = version(process(withUnrelated, second));

        assertFalse(version.hasProperty(HASH_PROPERTY));
        assertFalse(version.getChildNode(START_1).exists());
    }

    @Test
    void deletingJcrDataClearsFlowNodesAndParsedHash() throws Exception
    {
        final NodeState synced = process(EmptyNodeState.EMPTY_NODE, withBpmnXml(START_EVENT_XML));

        final NodeBuilder after = synced.builder();
        final NodeBuilder content = version(after).getChildNode(BPMN_XML).getChildNode(JCR_CONTENT);
        content.removeProperty(JCR_DATA);
        // Removing an unrelated property at the same stage must not clear anything on its own.
        content.removeProperty("jcr:mimeType");

        final NodeState version = version(process(synced, after));

        assertFalse(version.hasProperty(HASH_PROPERTY));
        assertFalse(version.getChildNode(START_1).exists());
    }

    @Test
    void reparsingPreservesChildrenThatAreNotFlowNodesOrSequenceFlows() throws Exception
    {
        final NodeState synced = process(EmptyNodeState.EMPTY_NODE, withBpmnXml(START_EVENT_XML));

        final NodeBuilder after = synced.builder();
        version(after).child("extension").setProperty(PRIMARY_TYPE, "nt:unstructured", Type.NAME);
        setBpmnXml(after, REPARSED_XML);

        final NodeState result = process(synced, after);
        final NodeState version = version(result);

        assertFalse(version.getChildNode(START_1).exists());
        assertTrue(version.getChildNode(ONLY_START).exists());
        assertTrue(version.getChildNode("extension").exists());
    }

    @Test
    void bpmnXmlWithoutAProcessElementParsesToNoFlowNodes() throws Exception
    {
        assertFalse(firstSave(NO_PROCESS_XML).getChildNode(START_1).exists());
    }

    @Test
    void bpmnXmlWithoutAProcessElementKeepsTheFlowNodesItHad() throws Exception
    {
        final NodeState synced = process(EmptyNodeState.EMPTY_NODE, withBpmnXml(START_EVENT_XML));
        final NodeBuilder after = synced.builder();
        setBpmnXml(after, NO_PROCESS_XML);

        final NodeState version = version(process(synced, after));

        assertTrue(version.getChildNode(START_1).exists());
        assertEquals(List.of("bpmnXml declares no process element"),
            version.getProperty(PARSE_PROBLEMS).getValue(Type.STRINGS));
    }

    @Test
    void aBreakingProblemMarksTheVersionInvalidAndKeepsItsOtherTags() throws Exception
    {
        final NodeBuilder base = base();
        version(base).setProperty(TAGS, List.of("draft"), Type.STRINGS);

        final NodeState version = firstSave(base, NO_PROCESS_XML);

        assertEquals(List.of("draft", INVALID), version.getProperty(TAGS).getValue(Type.STRINGS));
        assertEquals(List.of("bpmnXml declares no process element"),
            version.getProperty(PARSE_PROBLEMS).getValue(Type.STRINGS));
    }

    @Test
    void aProblemTheAuthorCanFixIsRecordedWithoutAdviceAndInvalidatesTheVersion() throws Exception
    {
        final NodeState version = firstSave(richBase(), DEFS_OPEN + PROCESS_OPEN
            + "    <bpmn:startEvent id=\"start1\"/>\n"
            + "    <bpmn:endEvent id=\"end1\"/>\n"
            + "    <bpmn:sequenceFlow id=\"flow1\" sourceRef=\"start1\" targetRef=\"end1\">\n"
            + "      <bpmn:conditionExpression>${approved}</bpmn:conditionExpression>\n"
            + "    </bpmn:sequenceFlow>\n"
            + PROCESS_CLOSE + DEFS_CLOSE);

        assertEquals(List.of("sequence flow guard is a conditionExpression, not a cond:condition (flow1,"
            + " conditionExpression=${approved})"), version.getProperty(PARSE_PROBLEMS).getValue(Type.STRINGS));
        assertEquals(List.of(INVALID), version.getProperty(TAGS).getValue(Type.STRINGS));
    }

    @Test
    void storesTheHashOfADiagramWhoseParseReportedProblems() throws Exception
    {
        assertEquals(sha256(GUARDED_BY_EXPRESSION_XML),
            firstSave(GUARDED_BY_EXPRESSION_XML).getProperty(HASH_PROPERTY).getValue(Type.STRING));
    }

    @Test
    void storesWhatTheParseReadFromTheVocabulary() throws Exception
    {
        final NodeState version = firstSave(REPARSED_XML);

        assertEquals(List.of("startEvent|child:|ext:|handler:"),
            version.getProperty(ELEMENTS_PROPERTY).getValue(Type.STRINGS));
        assertTrue(version.getProperty(VOCABULARY_PROPERTY).getValue(Type.STRING, 0)
            .startsWith("StartEvent@" + VocabularyFixture.id("StartEvent") + "@"));
    }

    @Test
    void storesEmptyListsForADiagramWithNoProcess() throws Exception
    {
        final NodeState version = firstSave(DEFS_OPEN + DEFS_CLOSE);

        assertEquals(List.of(), version.getProperty(ELEMENTS_PROPERTY).getValue(Type.STRINGS));
        assertEquals(List.of(), version.getProperty(VOCABULARY_PROPERTY).getValue(Type.STRINGS));
    }

    @Test
    void reparsesAnEarlierDiagramSavedAgainAfterOneWithProblems() throws Exception
    {
        final NodeState clean = process(EmptyNodeState.EMPTY_NODE, withBpmnXml(START_EVENT_XML));
        final NodeBuilder broken = clean.builder();
        setBpmnXml(broken, GUARDED_BY_EXPRESSION_XML);
        final NodeState withProblems = process(clean, broken);
        final NodeBuilder reverted = withProblems.builder();
        setBpmnXml(reverted, START_EVENT_XML);

        final NodeState version = version(process(withProblems, reverted));

        assertFalse(version.hasProperty(PARSE_PROBLEMS));
        assertFalse(version.hasProperty(TAGS));
        assertTrue(version.getChildNode(TASK_1).exists());
    }

    @Test
    void deletingBpmnXmlClearsTheProblemsAndTheInvalidTag() throws Exception
    {
        final NodeState synced = process(EmptyNodeState.EMPTY_NODE, withBpmnXml(GUARDED_BY_EXPRESSION_XML));
        final NodeBuilder after = synced.builder();
        version(after).getChildNode(BPMN_XML).remove();

        final NodeState version = version(process(synced, after));

        assertFalse(version.hasProperty(PARSE_PROBLEMS));
        assertFalse(version.hasProperty(TAGS));
    }

    @Test
    void aCleanParseClearsTheProblemsAndTheInvalidTagOnly() throws Exception
    {
        final NodeBuilder base = base();
        version(base).setProperty(TAGS, List.of(INVALID, "draft"), Type.STRINGS);
        version(base).setProperty(PARSE_PROBLEMS, List.of("stale"), Type.STRINGS);

        final NodeState version = firstSave(base, START_EVENT_XML);

        assertFalse(version.hasProperty(PARSE_PROBLEMS));
        assertEquals(List.of("draft"), version.getProperty(TAGS).getValue(Type.STRINGS));
    }

    @Test
    void aCleanParseRemovesTheTagsPropertyWhenInvalidWasTheOnlyTag() throws Exception
    {
        final NodeBuilder base = base();
        version(base).setProperty(TAGS, List.of(INVALID), Type.STRINGS);

        assertFalse(firstSave(base, START_EVENT_XML).hasProperty(TAGS));
    }

    @Test
    void aThrownParseFailureMarksTheVersionInvalid() throws Exception
    {
        final NodeState version = firstSave("<not-well-formed");

        assertEquals(List.of(INVALID), version.getProperty(TAGS).getValue(Type.STRINGS));
        assertEquals(1, version.getProperty(PARSE_PROBLEMS).count());
        assertTrue(version.getProperty(PARSE_PROBLEMS).getValue(Type.STRING, 0).contains("SAXParseException"));
    }

    @Test
    void replacedTagsKeepTheInvalidTagWhileProblemsRemain() throws Exception
    {
        final NodeState synced = process(EmptyNodeState.EMPTY_NODE, withBpmnXml(GUARDED_BY_EXPRESSION_XML));
        final NodeBuilder after = synced.builder();
        version(after).setProperty(TAGS, List.of("active"), Type.STRINGS);

        final NodeState version = version(process(synced, after));

        assertEquals(List.of("active", INVALID), version.getProperty(TAGS).getValue(Type.STRINGS));
    }

    @Test
    void removedTagsKeepTheInvalidTagWhileProblemsRemain() throws Exception
    {
        final NodeState synced = process(EmptyNodeState.EMPTY_NODE, withBpmnXml(GUARDED_BY_EXPRESSION_XML));
        final NodeBuilder after = synced.builder();
        version(after).removeProperty(TAGS);

        final NodeState version = version(process(synced, after));

        assertEquals(List.of(INVALID), version.getProperty(TAGS).getValue(Type.STRINGS));
    }

    @Test
    void anInvalidTagWithoutProblemsIsDropped() throws Exception
    {
        final NodeState synced = process(EmptyNodeState.EMPTY_NODE, withBpmnXml(START_EVENT_XML));
        final NodeBuilder after = synced.builder();
        version(after).setProperty(TAGS, List.of("active", INVALID), Type.STRINGS);

        final NodeState version = version(process(synced, after));

        assertEquals(List.of("active"), version.getProperty(TAGS).getValue(Type.STRINGS));
    }

    /** A collaboration declares one process per participant; only the first is parsed, and that is reported. */
    @Test
    void bpmnXmlWithSeveralProcessElementsParsesOnlyTheFirst() throws Exception
    {
        final NodeState version = firstSave(
            DEFS_OPEN
            + PROCESS_OPEN
            + "    <bpmn:startEvent id=\"first\"/>\n"
            + PROCESS_CLOSE
            + "  <bpmn:process id=\"process2\">\n"
            + "    <bpmn:startEvent id=\"second\"/>\n"
            + PROCESS_CLOSE
            + DEFS_CLOSE);

        assertTrue(version.getChildNode("first").exists());
        assertFalse(version.getChildNode("second").exists());
    }

    @Test
    void richBpmnXmlExercisesEveryMatchingAndPropertyBranch() throws Exception
    {
        final NodeState version = firstSave(richBase(), RICH_XML);

        // Plain start event: the message-requiring candidate doesn't match, falls back to the plain one.
        final NodeState start = version.getChildNode(START_1);
        assertTrue(start.exists());
        assertEquals(VocabularyFixture.id("StartEvent"), start.getProperty(FLOW_NODE_TYPE).getValue(Type.REFERENCE));

        // Start event with a message child: the higher-priority message candidate matches.
        final NodeState msgStart = version.getChildNode("msgStart1");
        assertTrue(msgStart.exists());
        assertEquals(VocabularyFixture.id("MessageStartEvent"),
            msgStart.getProperty(FLOW_NODE_TYPE).getValue(Type.REFERENCE));

        // Attribute parameters, stored in the types they were declared with, and the JSON jcrProperties, whose
        // value types carry over as they are.
        final NodeState task = version.getChildNode(TASK_1);
        assertTrue(task.exists());
        assertEquals("7", task.getProperty("priority").getValue(Type.STRING));
        assertEquals(true, task.getProperty("asynchronous").getValue(Type.BOOLEAN));
        assertEquals(true, task.getProperty("catching").getValue(Type.BOOLEAN));
        assertEquals(false, task.getProperty("cancelled").getValue(Type.BOOLEAN));
        assertEquals(3L, task.getProperty("weight").getValue(Type.LONG));
        assertEquals(1.5, task.getProperty("ratio").getValue(Type.DOUBLE));
        // The vocabulary supplies a label, but the diagram is the authority on what an element is called, so the
        // element's own name wins -- as it does over any other configured property that names part of its identity.
        assertEquals("Review", task.getProperty("label").getValue(Type.STRING));
        assertEquals(TASK_1, task.getProperty("elementId").getValue(Type.STRING));
        assertEquals(VocabularyFixture.id("UserTask"), task.getProperty(FLOW_NODE_TYPE).getValue(Type.REFERENCE));
        // A quoted JSON value stays a string, even when its text would parse as a number.
        assertEquals("007", task.getProperty("code").getValue(Type.STRING));
        // A JSON null has no JCR equivalent to store, so it is reported and skipped.
        assertFalse(task.hasProperty("unset"));
        assertFalse(task.hasProperty("missingAttr"));

        // An element with no id, and one with a completely unconfigured type, are both skipped.
        assertFalse(version.getChildNode("gw1").exists());
        // The only candidate for intermediateCatchEvent requires a child this element doesn't have, even though
        // it does have a (different) child.
        assertFalse(version.getChildNode("ice1").exists());

        // A matched element with no name attribute at all.
        final NodeState end2 = version.getChildNode("end2");
        assertTrue(end2.exists());
        assertFalse(end2.hasProperty("label"));

        // SequenceFlow branches: name, blank condition expression, condition expression, isDefault, missing
        // target, missing source, unknown source, unknown target.
        final NodeState flow1 = start.getChildNode(FLOW_1);
        assertEquals("Proceed", flow1.getProperty("label").getValue(Type.STRING));
        assertFalse(flow1.hasProperty("conditionExpression"));

        final NodeState flow2 = task.getChildNode(FLOW_2);
        assertFalse(flow2.hasProperty("conditionExpression"));
        assertEquals(true, flow2.getProperty("isDefault").getValue(Type.BOOLEAN));

        assertFalse(task.getChildNode("flowBad").exists());
        assertFalse(start.getChildNode("flowNoTarget").exists());
        assertFalse(task.getChildNode("flowUnknown").exists());
        // An arc whose target was never created would be one the engine cannot follow.
        assertFalse(start.getChildNode("flowGhostTarget").exists());
    }

    /** An event carrying an {@code attachedToRef} is stored inside the activity it names. */
    @Test
    void boundaryEventsAreStoredInsideTheActivityTheyWatch() throws Exception
    {
        final NodeBuilder root = richBase();
        VocabularyFixture.parameter(timerBoundaryEvent(root), CANCEL_ACTIVITY, "boolean", 0, 1)
            .setProperty(XML_LOCATION, "bpmnAttribute");

        final NodeState version = firstSave(root,
            DEFS_OPEN
            + PROCESS_OPEN
            + "    <bpmn:userTask id=\"task1\" name=\"Review\"/>\n"
            + "    <bpmn:userTask id=\"task2\" name=\"Escalate\"/>\n"
            + "    <bpmn:boundaryEvent id=\"deadline\" attachedToRef=\"task1\" cancelActivity=\"true\">\n"
            + "      <bpmn:timerEventDefinition/>\n"
            + "    </bpmn:boundaryEvent>\n"
            + "    <bpmn:boundaryEvent id=\"reminder\" attachedToRef=\"task2\" cancelActivity=\"false\">\n"
            + "      <bpmn:timerEventDefinition/>\n"
            + "    </bpmn:boundaryEvent>\n"
            + "    <bpmn:boundaryEvent id=\"defaulted\" attachedToRef=\"task2\">\n"
            + "      <bpmn:timerEventDefinition/>\n"
            + "    </bpmn:boundaryEvent>\n"
            + "    <bpmn:boundaryEvent id=\"orphan\" attachedToRef=\"ghost\">\n"
            + "      <bpmn:timerEventDefinition/>\n"
            + "    </bpmn:boundaryEvent>\n"
            + "    <bpmn:boundaryEvent id=\"unattached\">\n"
            + "      <bpmn:timerEventDefinition/>\n"
            + "    </bpmn:boundaryEvent>\n"
            + "    <bpmn:boundaryEvent id=\"unconfigured\" attachedToRef=\"task1\">\n"
            + "      <bpmn:signalEventDefinition/>\n"
            + "    </bpmn:boundaryEvent>\n"
            + PROCESS_CLOSE
            + DEFS_CLOSE);

        final NodeState task1 = version.getChildNode(TASK_1);
        final NodeState deadline = task1.getChildNode("deadline");
        assertTrue(deadline.exists());
        assertEquals("wf:IntermediateCatchingEvent", deadline.getProperty(PRIMARY_TYPE).getValue(Type.NAME));
        assertEquals(VocabularyFixture.id("TimerBoundaryEvent"),
            deadline.getProperty(FLOW_NODE_TYPE).getValue(Type.REFERENCE));
        assertEquals("deadline", deadline.getProperty("elementId").getValue(Type.STRING));
        assertEquals("wf/IntermediateEvent", deadline.getProperty(RESOURCE_SUPER_TYPE).getValue(Type.STRING));
        assertEquals(true, deadline.getProperty(CANCEL_ACTIVITY).getValue(Type.BOOLEAN));

        final NodeState task2 = version.getChildNode("task2");
        assertEquals(false, task2.getChildNode("reminder").getProperty(CANCEL_ACTIVITY).getValue(Type.BOOLEAN));
        // No cancelActivity attribute leaves the node type's own default in place rather than guessing.
        assertFalse(task2.getChildNode("defaulted").hasProperty(CANCEL_ACTIVITY));

        // Never stored beside the activity, whatever goes wrong.
        assertFalse(version.getChildNode("deadline").exists());
        assertFalse(version.getChildNode("orphan").exists());
        assertFalse(version.getChildNode("unattached").exists());
        assertFalse(task1.getChildNode("unconfigured").exists());
    }

    /**
     * The node name is the BPMN id, and not every id can be one. Oak's own name validation never sees nodes an
     * editor adds to the builder, so an unusable name would otherwise be stored unaddressable — or, for an id that
     * happens to name an existing child, would retype that child, and {@code bpmn.xml} is the child that matters:
     * the next reparse would then delete the diagram it was derived from.
     */
    @Test
    void elementIdsThatCannotBeNodeNamesAreSkipped() throws Exception
    {
        final NodeState version = firstSave(
            DEFS_OPEN
            + PROCESS_OPEN
            + "    <bpmn:startEvent id=\"a/b\"/>\n"
            + "    <bpmn:startEvent id=\"ns:foo\"/>\n"
            + "    <bpmn:startEvent id=\"a[1]\"/>\n"
            + "    <bpmn:startEvent id=\"a|b\"/>\n"
            + "    <bpmn:startEvent id=\"a*b\"/>\n"
            + "    <bpmn:startEvent id=\" leading\"/>\n"
            + "    <bpmn:startEvent id=\".\"/>\n"
            + "    <bpmn:startEvent id=\"..\"/>\n"
            + "    <bpmn:startEvent id=\"bpmn.xml\"/>\n"
            + "    <bpmn:endEvent id=\"good\"/>\n"
            + "    <bpmn:sequenceFlow id=\"a/flow\" sourceRef=\"good\" targetRef=\"good\"/>\n"
            + PROCESS_CLOSE
            + DEFS_CLOSE);

        // The diagram itself survives, still a file rather than a start event.
        assertEquals("nt:file", version.getChildNode(BPMN_XML).getProperty(PRIMARY_TYPE).getValue(Type.NAME));
        assertTrue(version.getChildNode(BPMN_XML).getChildNode(JCR_CONTENT).hasProperty(JCR_DATA));

        final List<String> names = new ArrayList<>();
        version.getChildNodeNames().forEach(names::add);
        assertEquals(List.of(BPMN_XML, "good"), names);

        final NodeState good = version.getChildNode("good");
        assertTrue(good.exists());
        assertEquals(0, good.getChildNodeCount(Long.MAX_VALUE));
    }

    /**
     * BPMN ids are unique within a document, but nothing enforces that, and {@code NodeBuilder.child} hands back the
     * node the first element already populated — merging two elements into one that carries the primary type of the
     * second and properties of both. The later element is dropped instead.
     */
    @Test
    void elementsReusingAnEarlierIdAreSkipped() throws Exception
    {
        final NodeBuilder root = richBase();
        VocabularyFixture.parameter(timerBoundaryEvent(root), CANCEL_ACTIVITY, "boolean", 0, 1)
            .setProperty(XML_LOCATION, "bpmnAttribute");

        final NodeState version = firstSave(root,
            DEFS_OPEN
            + PROCESS_OPEN
            + "    <bpmn:userTask id=\"dup\" name=\"TheTask\"/>\n"
            + "    <bpmn:startEvent id=\"dup\" name=\"TheEvent\"/>\n"
            + "    <bpmn:boundaryEvent id=\"dup\" attachedToRef=\"dup\">\n"
            + "      <bpmn:timerEventDefinition/>\n"
            + "    </bpmn:boundaryEvent>\n"
            + "    <bpmn:sequenceFlow id=\"dup\" sourceRef=\"dup\" targetRef=\"dup\"/>\n"
            + PROCESS_CLOSE
            + DEFS_CLOSE);

        // The first element to claim the id keeps it, with none of the later ones' type or properties mixed in.
        final NodeState dup = version.getChildNode("dup");
        assertEquals("wf:Activity", dup.getProperty(PRIMARY_TYPE).getValue(Type.NAME));
        assertEquals("TheTask", dup.getProperty("label").getValue(Type.STRING));
        assertEquals(VocabularyFixture.id("UserTask"), dup.getProperty(FLOW_NODE_TYPE).getValue(Type.REFERENCE));
        assertEquals(0, dup.getChildNodeCount(Long.MAX_VALUE));
    }

    /**
     * {@code /WorkflowTypes} accepts residual children and properties, so a half-authored entry can carry an
     * {@code xmlElement} without the {@code jcrNodeType} or the identity a stored node needs. Writing a null into
     * Oak throws, and an exception out of a commit editor aborts the whole commit — so such an entry has to be
     * recognized and skipped instead.
     */
    @Test
    void incompleteFlowNodeTypesAreSkippedWithoutFailingTheCommit() throws Exception
    {
        final NodeBuilder root = base();
        final NodeBuilder types = root.child("WorkflowTypes");
        // Matches, but names no node type to create.
        final NodeBuilder noType = types.child("NoNodeType");
        noType.setProperty(PRIMARY_TYPE, "wf:FlowNodeType", Type.NAME);
        noType.setProperty("jcr:uuid", UUID.randomUUID().toString());
        noType.setProperty("xmlElement", "bpmn:parallelGateway");
        // Matches and names a node type, but is not referenceable, so nothing could point at it.
        final NodeBuilder noUuid = types.child("NoUuid");
        noUuid.setProperty(PRIMARY_TYPE, "wf:FlowNodeType", Type.NAME);
        noUuid.setProperty("xmlElement", "bpmn:inclusiveGateway");
        noUuid.setProperty("jcrNodeType", "wf:InclusiveGateway");

        final NodeState version = firstSave(root,
            DEFS_OPEN
            + PROCESS_OPEN
            + "    <bpmn:parallelGateway id=\"gwNoType\"/>\n"
            + "    <bpmn:inclusiveGateway id=\"gwNoUuid\"/>\n"
            + "    <bpmn:startEvent id=\"start1\"/>\n"
            + PROCESS_CLOSE
            + DEFS_CLOSE);

        assertFalse(version.getChildNode("gwNoType").exists());
        assertFalse(version.getChildNode("gwNoUuid").exists());
        // The rest of the diagram still parses, and the commit still succeeds.
        assertTrue(version.getChildNode(START_1).exists());
        // Only an administrator can complete a vocabulary entry, and the author is told so.
        final PropertyState problems = version.getProperty(PARSE_PROBLEMS);
        // Each element is reported for the entry that was passed over, then for finding no entry at all.
        assertEquals(4, problems.count());
        for (int i = 0; i < problems.count(); i++) {
            assertTrue(problems.getValue(Type.STRING, i).endsWith(". Please contact an administrator"));
        }
        assertTrue(problems.getValue(Type.STRING, 0).startsWith("FlowNodeType declares no usable jcrNodeType ("));
    }

    /**
     * {@code jcrProperties} is a JSON object, and the vocabulary is content: a malformed one must cost only its own
     * properties, not the parse and not the commit.
     */
    @Test
    void unparseableJcrPropertiesAreIgnored() throws Exception
    {
        final NodeBuilder root = base();
        root.child("WorkflowTypes").getChildNode("StartEvent").setProperty("jcrProperties", "{not json");
        root.child("WorkflowTypes").getChildNode("EndEvent").setProperty("jcrProperties", "[1, 2]");

        final NodeState version = firstSave(root, START_EVENT_XML);

        final NodeState start = version.getChildNode(START_1);
        assertTrue(start.exists());
        assertEquals("Start", start.getProperty("label").getValue(Type.STRING));
        assertTrue(version.getChildNode(END_1).exists());
        final PropertyState problems = version.getProperty(PARSE_PROBLEMS);
        assertEquals(2, problems.count());
        assertTrue(problems.getValue(Type.STRING, 0).endsWith(". Please contact an administrator"));
        assertTrue(problems.getValue(Type.STRING, 1).endsWith(". Please contact an administrator"));
    }

    /** The engine evaluates a cond:condition; a BPMN expression is reported, and the arc made without it. */
    @Test
    void reportsAConditionExpressionItCannotEvaluate() throws Exception
    {
        final NodeState version = firstSave(
            DEFS_OPEN
            + PROCESS_OPEN
            + "    <bpmn:startEvent id=\"start1\"/>\n"
            + "    <bpmn:endEvent id=\"end1\"/>\n"
            + "    <bpmn:sequenceFlow id=\"flow1\" sourceRef=\"start1\" targetRef=\"end1\">\n"
            + "      <bpmn:conditionExpression>outcome == 'approved'</bpmn:conditionExpression>\n"
            + "    </bpmn:sequenceFlow>\n"
            + PROCESS_CLOSE
            + DEFS_CLOSE);

        assertTrue(version.getChildNode(START_1).getChildNode(FLOW_1).exists());
        assertStored(version, "sequence flow guard is a conditionExpression, not a cond:condition", FLOW_1);
    }

    /** A guard belongs to the arc that declares it, not to whatever an extension nested further down. */
    @Test
    void onlyADirectConditionExpressionChildCounts() throws Exception
    {
        final NodeState version = firstSave(
            DEFS_OPEN
            + PROCESS_OPEN
            + "    <bpmn:startEvent id=\"start1\"/>\n"
            + "    <bpmn:endEvent id=\"end1\"/>\n"
            + "    <bpmn:sequenceFlow id=\"flow1\" sourceRef=\"start1\" targetRef=\"end1\">\n"
            + "      <bpmn:extensionElements>\n"
            + "        <bpmn:conditionExpression>${notMine}</bpmn:conditionExpression>\n"
            + "      </bpmn:extensionElements>\n"
            + "    </bpmn:sequenceFlow>\n"
            + PROCESS_CLOSE
            + DEFS_CLOSE);

        assertFalse(version.getChildNode(START_1).getChildNode(FLOW_1).hasProperty("conditionExpression"));
    }

    @Test
    void arrayValuedJcrDataIsIgnored() throws Exception
    {
        final NodeState before = base().getNodeState();
        final NodeBuilder after = before.builder();
        bpmnContent(after).setProperty(JCR_DATA, List.of(START_EVENT_XML), Type.STRINGS);

        final NodeState result = process(before, after);
        final NodeState version = version(result);

        assertFalse(version.hasProperty(HASH_PROPERTY));
        assertFalse(version.getChildNode(START_1).exists());
    }

    /**
     * Exercises {@code isFlowNodeOrSequenceFlow}'s two ways of settling the question without ever consulting
     * {@code rep:supertypes}: a child with no {@code jcr:primaryType} at all (not a flow node), and children whose
     * {@code jcr:primaryType} is exactly {@code wf:FlowNode}/{@code wf:SequenceFlow} themselves, not a subtype
     * (are).
     */
    @Test
    void reparsingHandlesChildrenWithNoPrimaryTypeOrAnExactFlowNodeOrSequenceFlowType() throws Exception
    {
        final NodeState synced = process(EmptyNodeState.EMPTY_NODE, withBpmnXml(START_EVENT_XML));

        final NodeBuilder after = synced.builder();
        version(after).child("noPrimaryTypeAtAll");
        version(after).child("bareFlowNode").setProperty(PRIMARY_TYPE, "wf:FlowNode", Type.NAME);
        version(after).child("bareSequenceFlow").setProperty(PRIMARY_TYPE, "wf:SequenceFlow", Type.NAME);
        setBpmnXml(after, REPARSED_XML);

        final NodeState result = process(synced, after);
        final NodeState version = version(result);

        assertTrue(version.getChildNode("noPrimaryTypeAtAll").exists());
        assertFalse(version.getChildNode("bareFlowNode").exists());
        assertFalse(version.getChildNode("bareSequenceFlow").exists());
        assertTrue(version.getChildNode(ONLY_START).exists());
    }

    @Test
    void passesOverAnEntryWhoseNodeTypeNoFlowNodeCanHave() throws Exception
    {
        for (final String type : List.of("wf:Unregistered", "nt:unstructured", "mix:created")) {
            final NodeBuilder root = base();
            VocabularyFixture.entry(root, "Gateway", "bpmn:exclusiveGateway", type, 0);

            final NodeState version = firstSave(root, GATEWAY_XML);

            assertFalse(version.getChildNode("gateway").exists(), type);
            assertStored(version, "FlowNodeType declares no usable jcrNodeType", "gateway");
        }
    }

    @Test
    void aReparseReplacesANodeWhoseTypeWasUnregisteredSince() throws Exception
    {
        final NodeBuilder root = base();
        VocabularyFixture.entry(root, "Gateway", "bpmn:exclusiveGateway", "wf:ExclusiveGateway", 0);
        setBpmnXml(root, GATEWAY_XML);
        final NodeBuilder saved = process(EmptyNodeState.EMPTY_NODE, root).builder();
        version(saved).getChildNode("gateway").setProperty(PRIMARY_TYPE, "wf:Unregistered", Type.NAME);
        version(saved).removeProperty(HASH_PROPERTY);

        final NodeState version = bumpRevision(saved.getNodeState());

        assertEquals("wf:ExclusiveGateway", version.getChildNode("gateway").getName(PRIMARY_TYPE));
    }

    /**
     * The workflow node types are meant to be extended, and a subtype whose diagram is silently never parsed would
     * be the least visible way for that extensibility to fail.
     */
    @Test
    void subtypesOfWorkflowVersionAreSyncedToo() throws Exception
    {
        final NodeBuilder root = base();
        NodeTypesFixture.register(root, "[x:ApprovalVersion] > wf:WorkflowVersion, data:Entity\n");
        version(root).setProperty(PRIMARY_TYPE, "x:ApprovalVersion", Type.NAME);
        // Siblings that are not versions are walked past: one with an unrelated type, one with none at all.
        descend(root, WORKFLOWS_PATH, DEFINITION_NAME, "notAVersion")
            .setProperty(PRIMARY_TYPE, "nt:unstructured", Type.NAME);
        descend(root, WORKFLOWS_PATH, DEFINITION_NAME, "noTypeAtAll").setProperty("something", "else");

        final NodeState version = firstSave(root, START_EVENT_XML);

        assertEquals(sha256(START_EVENT_XML), version.getProperty(HASH_PROPERTY).getValue(Type.STRING));
        assertTrue(version.getChildNode(START_1).exists());
    }

    @Test
    void parsesDiagramsUnderEveryHomepageThatHoldsWorkflowDefinitions() throws Exception
    {
        // A deployment may add trees beyond /Workflows and /SystemWorkflows.
        // Matching only by name would silently skip their diagrams, leaving a version that looks authored but
        // has no flow nodes.
        final NodeBuilder root = base();
        homepage(root, "SystemWorkflows");
        final NodeState before = root.getNodeState();
        final NodeBuilder after = before.builder();
        final NodeBuilder version = descend(after, "SystemWorkflows", DEFINITION_NAME, VERSION_NAME);
        version.setProperty(PRIMARY_TYPE, "wf:WorkflowVersion", Type.NAME);
        final NodeBuilder content = version.child(BPMN_XML).child(JCR_CONTENT);
        version.getChildNode(BPMN_XML).setProperty(PRIMARY_TYPE, "nt:file", Type.NAME);
        content.setProperty(PRIMARY_TYPE, "nt:resource", Type.NAME);
        content.setProperty(JCR_DATA, START_EVENT_XML);

        final NodeState parsed = descend(process(before, after).builder(),
            "SystemWorkflows", DEFINITION_NAME, VERSION_NAME).getNodeState();

        assertEquals(sha256(START_EVENT_XML), parsed.getProperty(HASH_PROPERTY).getValue(Type.STRING));
        assertTrue(parsed.getChildNode(START_1).exists());
    }

    @Test
    void staysOutOfRootChildrenThatHoldSomethingElse() throws Exception
    {
        // A tree declaring a different childNodeType, and one declaring none, are both skipped.
        // Descending into everything would mean reading node types on every commit in the repository.
        final NodeBuilder root = base();
        root.child("Submissions").setProperty("childNodeType", "sub:Submission");
        final NodeState before = root.getNodeState();
        final NodeBuilder after = before.builder();
        for (final String tree : List.of("Submissions", "Unlabelled")) {
            final NodeBuilder version = descend(after, tree, DEFINITION_NAME, VERSION_NAME);
            version.setProperty(PRIMARY_TYPE, "wf:WorkflowVersion", Type.NAME);
            final NodeBuilder content = version.child(BPMN_XML).child(JCR_CONTENT);
            version.getChildNode(BPMN_XML).setProperty(PRIMARY_TYPE, "nt:file", Type.NAME);
            content.setProperty(PRIMARY_TYPE, "nt:resource", Type.NAME);
            content.setProperty(JCR_DATA, START_EVENT_XML);
        }

        final NodeBuilder result = process(before, after).builder();

        for (final String tree : List.of("Submissions", "Unlabelled")) {
            final NodeState untouched =
                descend(result, tree, DEFINITION_NAME, VERSION_NAME).getNodeState();
            assertFalse(untouched.hasProperty(HASH_PROPERTY));
            assertFalse(untouched.getChildNode(START_1).exists());
        }
    }

    /**
     * Checks that a problem about the BPMN element it concerns is stored on the version.
     *
     * @param version the version parsed
     * @param problem the phrase it was reported under
     * @param element the id of the BPMN element it is about
     */
    private static void assertStored(final NodeState version, final String problem, final String element)
    {
        final PropertyState problems = version.getProperty(PARSE_PROBLEMS);
        assertTrue(problems != null && StreamSupport.stream(problems.getValue(Type.STRINGS).spliterator(), false)
            .anyMatch(line -> line.startsWith(problem + " (" + element)), () -> String.valueOf(problems));
    }
}
