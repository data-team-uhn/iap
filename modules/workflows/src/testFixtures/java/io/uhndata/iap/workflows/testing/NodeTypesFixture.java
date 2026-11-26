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
package io.uhndata.iap.workflows.testing;

import java.util.List;
import java.util.stream.Collectors;

import org.apache.jackrabbit.oak.spi.state.NodeBuilder;
import org.apache.jackrabbit.oak.spi.state.NodeState;

import io.uhndata.iap.utils.NodeTypeRegistries;
import io.uhndata.iap.utils.NodeTypeRegistry;
import io.uhndata.iap.utils.testing.RegisteredNodeTypes;

/**
 * The node types a BPMN parse reads, registered by Oak in a repository's {@code /jcr:system/jcr:nodeTypes}.
 *
 * <p>The parser asks the registry whether a node is a flow node worth clearing on a reparse, which parameters a node
 * can hold, and what a created node is given by default. The types here answer those questions the way the
 * platform's own do. Content types take any property and any child, and autocreate their resource types and their
 * creation stamps.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
public final class NodeTypesFixture
{
    /** Declares the prefixes the types use, and {@code x} for a test's own. */
    private static final String NAMESPACES = String.join("\n",
        "<wf = 'https://iap.uhndata.io/wf/'>",
        "<cond = 'https://iap.uhndata.io/cond/'>",
        "<data = 'https://iap.uhndata.io/data/'>",
        "<mail = 'https://iap.uhndata.io/mail/'>",
        "<sling = 'http://sling.apache.org/jcr/sling/1.0'>",
        "<x = 'https://iap.uhndata.io/test/x/'>",
        "");

    /** What a content type holds: any property, single or multiple, and any child. */
    private static final String FREE_FORM = String.join("\n",
        "  - * (undefined) multiple",
        "  - * (undefined)",
        "  + * (nt:base) = nt:unstructured",
        "");

    private static final String FLOW_NODE = "wf:FlowNode";

    private static final String EVENT = "wf:Event";

    private static final String INTERMEDIATE_EVENT = "wf:IntermediateEvent";

    private static final String GATEWAY = "wf:Gateway";

    private static final String FLOW_NODE_TYPE = "wf:FlowNodeType";

    private static final String ENTITY_PART = "data:EntityPart";

    private static final String CONDITION = "cond:Condition";

    private static final String CONDITION_OPERAND = "cond:ConditionOperand";

    private static final String TYPES = NAMESPACES + String.join("\n",
        "[sling:Folder] > nt:folder",
        FREE_FORM.replace("= nt:unstructured", "= sling:Folder"),
        "[mail:Template] > sling:Folder",
        free("data:Entity"),
        free(ENTITY_PART),
        free("wf:WorkflowDefinition"),
        free("wf:WorkflowVersion"),
        free("wf:Parameter"),
        free("wf:ParameterOption"),
        free("wf:Parameters"),
        free(FLOW_NODE),
        "[" + EVENT + "] > " + FLOW_NODE,
        "[" + INTERMEDIATE_EVENT + "] > " + EVENT,
        "[" + GATEWAY + "] > " + FLOW_NODE,
        content("wf:StartEvent", EVENT),
        content("wf:EndEvent", EVENT),
        content("wf:IntermediateCatchingEvent", INTERMEDIATE_EVENT),
        content("wf:IntermediateThrowingEvent", INTERMEDIATE_EVENT),
        content("wf:Activity", FLOW_NODE),
        content("wf:ExclusiveGateway", GATEWAY),
        content("wf:InclusiveGateway", GATEWAY),
        content("wf:ParallelGateway", GATEWAY),
        content("wf:EventBasedGateway", GATEWAY),
        free(FLOW_NODE_TYPE),
        List.of("wf:CatchingEventType", "wf:ThrowingEventType", "wf:ActivityType", "wf:GatewayType",
            "wf:SequenceFlowType").stream().map(entry -> content(entry, FLOW_NODE_TYPE))
            .collect(Collectors.joining()),
        content("wf:SequenceFlow", ENTITY_PART),
        free(CONDITION),
        content("cond:ConditionGroup", CONDITION),
        content("cond:SingleCondition", CONDITION)
            + "  + operandB (" + CONDITION_OPERAND + ") = " + CONDITION_OPERAND + " autocreated\n",
        content(CONDITION_OPERAND, ENTITY_PART) + "  - source (string) = 'literal' autocreated\n");

    private NodeTypesFixture()
    {
        // Utility class, no instances allowed
    }

    /**
     * Registers every {@code wf:FlowNode}/{@code wf:SequenceFlow} type a diagram can be parsed into, the
     * {@code wf:FlowNodeType} subtypes the vocabulary is written in, and the types its declarations and the content
     * around a workflow have.
     *
     * @param root the repository root builder to register them in
     */
    public static void register(final NodeBuilder root)
    {
        register(root, "");
    }

    /**
     * Registers the same types and a test's own besides, which may use the {@code x} prefix.
     *
     * @param root the repository root builder to register them in
     * @param cnd the test's own node types, without namespace declarations
     */
    public static void register(final NodeBuilder root, final String cnd)
    {
        RegisteredNodeTypes.register(root, TYPES + cnd);
    }

    /**
     * What gives the code under test its node types, as the running repository does.
     *
     * @return a registry for any repository state
     */
    public static NodeTypeRegistries registries()
    {
        return RegisteredNodeTypes.registries();
    }

    /**
     * The node types a repository state registers.
     *
     * @param root the repository root
     * @return its node types
     */
    public static NodeTypeRegistry nodeTypesOf(final NodeState root)
    {
        return registries().of(root);
    }

    /** A type holding anything, which records when and by whom its nodes were created. */
    private static String free(final String name)
    {
        return "[" + name + "] > nt:base, mix:created\n" + FREE_FORM;
    }

    /** A concrete content type, autocreating its resource type and its supertype's. */
    private static String content(final String name, final String supertype)
    {
        return "[" + name + "] > " + supertype + "\n"
            + "  - sling:resourceType (string) = '" + name.replace(':', '/') + "' autocreated\n"
            + "  - sling:resourceSuperType (string) = '" + supertype.replace(':', '/') + "' autocreated\n";
    }
}
