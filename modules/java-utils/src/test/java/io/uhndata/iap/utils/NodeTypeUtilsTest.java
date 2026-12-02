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
package io.uhndata.iap.utils;

import java.util.Calendar;
import java.util.List;

import org.apache.jackrabbit.oak.api.Type;
import org.apache.jackrabbit.oak.plugins.memory.EmptyNodeState;
import org.apache.jackrabbit.oak.spi.state.NodeBuilder;
import org.apache.jackrabbit.oak.spi.state.NodeState;
import org.apache.jackrabbit.util.ISO8601;
import org.junit.jupiter.api.Test;

import io.uhndata.iap.utils.testing.RegisteredNodeTypes;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link NodeTypeUtils}.
 *
 * @version $Id$
 * @since 0.1.0
 */
class NodeTypeUtilsTest
{
    private static final String NAMESPACES = "<x = 'https://iap.uhndata.io/test/x/'>\n"
        + "<data = 'https://iap.uhndata.io/data/'>\n";

    private static final String VERSION = "x:Version";

    private static final String ENTITY = "data:Entity";

    private static final String MIXIN = "x:Tracked";

    private static final String TRACKABLE = "x:Trackable";

    private static final String THING = "x:Thing";

    private static final String PART = "x:Part";

    private static final String SOURCE = "source";

    private static final String OPERAND = "operand";

    private static final String PRIMARY_TYPE = "jcr:primaryType";

    private static final Calendar NOW = Calendar.getInstance();

    /** A registry knowing a version that is an entity, and a mixin that is trackable. */
    private NodeState repository()
    {
        final NodeBuilder root = EmptyNodeState.EMPTY_NODE.builder();
        RegisteredNodeTypes.register(root, NAMESPACES
            + "[data:Entity]\n[x:Version] > data:Entity\n[x:Trackable] mixin\n[x:Tracked] > x:Trackable mixin\n");
        return root.getNodeState();
    }

    @Test
    void findsTheRegistryUnderTheRoot()
    {
        assertTrue(NodeTypeUtils.registry(repository()).hasChildNode(VERSION));
    }

    @Test
    void aTypeIsOrExtendsItselfAndItsSupertypes()
    {
        final NodeState registry = NodeTypeUtils.registry(repository());

        assertTrue(NodeTypeUtils.isOrExtends(VERSION, VERSION, registry));
        assertTrue(NodeTypeUtils.isOrExtends(VERSION, ENTITY, registry));
        assertFalse(NodeTypeUtils.isOrExtends(VERSION, TRACKABLE, registry));
        assertFalse(NodeTypeUtils.isOrExtends("x:Unregistered", ENTITY, registry));
        assertFalse(NodeTypeUtils.isOrExtends(null, ENTITY, registry));
    }

    @Test
    void aNodeIsOfTypeByItsPrimaryTypeOrAMixin()
    {
        final NodeState registry = NodeTypeUtils.registry(repository());
        final NodeState node = EmptyNodeState.EMPTY_NODE.builder()
            .setProperty("jcr:primaryType", VERSION, Type.NAME)
            .setProperty("jcr:mixinTypes", List.of(MIXIN), Type.NAMES)
            .getNodeState();

        assertTrue(NodeTypeUtils.isOfType(node, ENTITY, registry));
        assertTrue(NodeTypeUtils.isOfType(node, TRACKABLE, registry));
        assertFalse(NodeTypeUtils.isOfType(node, "x:Other", registry));
        assertFalse(NodeTypeUtils.isOfType(EmptyNodeState.EMPTY_NODE, ENTITY, registry));
    }

    @Test
    void fillsInASingleValuedDefault()
    {
        assertEquals("x/Thing", filled().getString("sling:resourceType"));
    }

    @Test
    void fillsInAMultiValuedDefault()
    {
        assertEquals(List.of("a", "b"), filled().getProperty("labels").getValue(Type.STRINGS));
    }

    @Test
    void keepsAValueTheNodeAlreadyHas()
    {
        assertEquals("mine", filled().getString("kept"));
    }

    @Test
    void fillsInWhatAMixinAutocreates()
    {
        assertTrue(filled().getBoolean("tracked"));
    }

    @Test
    void givesTheNodeAnIdentifier()
    {
        assertEquals(36, filled().getString("jcr:uuid").length());
    }

    @Test
    void recordsWhenAndByWhomTheNodeWasCreated()
    {
        final NodeBuilder node = filled();

        assertEquals(ISO8601.format(NOW), node.getProperty("jcr:created").getValue(Type.DATE));
        assertEquals("alice", node.getString("jcr:createdBy"));
    }

    @Test
    void givesNoValueForAMissingDefault()
    {
        final NodeBuilder node = filled();

        assertFalse(node.hasProperty("unset"));
    }

    @Test
    void appliesNoDefinitionThatDoesNotAutocreate()
    {
        assertFalse(filled().hasProperty("optional"));
    }

    @Test
    void createsAChildTheTypeAutocreatesAndFillsItIn()
    {
        final NodeBuilder node = filled();

        assertEquals(PART, node.getChildNode(OPERAND).getName(PRIMARY_TYPE));
        assertEquals("literal", node.getChildNode(OPERAND).getString(SOURCE));
    }

    @Test
    void keepsAChildTheNodeAlreadyHas()
    {
        assertEquals("tags", filled().getChildNode("given").getString(SOURCE));
    }

    @Test
    void createsNoChildThatDoesNotAutocreateOrHasNoName()
    {
        final NodeBuilder node = filled();

        assertFalse(node.hasChildNode("manual"));
        assertFalse(node.hasChildNode("anonymous"));
    }

    @Test
    void recordsNobodyWithNoUser()
    {
        final NodeBuilder node = EmptyNodeState.EMPTY_NODE.builder().setProperty(PRIMARY_TYPE, THING, Type.NAME);

        NodeTypeUtils.autoCreateItems(node, autocreatingRegistry(), null, Calendar.getInstance());

        assertEquals("", node.getString("jcr:lastModifiedBy"));
    }

    @Test
    void fillingTwiceChangesNothing()
    {
        final NodeState registry = autocreatingRegistry();
        final NodeBuilder node = EmptyNodeState.EMPTY_NODE.builder().setProperty(PRIMARY_TYPE, THING, Type.NAME);
        NodeTypeUtils.autoCreateItems(node, registry, "alice", Calendar.getInstance());
        final NodeState once = node.getNodeState();

        NodeTypeUtils.autoCreateItems(node, registry, "bob", Calendar.getInstance());

        assertEquals(once, node.getNodeState());
    }

    /** A node of a type autocreating one of everything, with a mixin, a value and a child of its own, filled in. */
    private NodeBuilder filled()
    {
        final NodeBuilder node = EmptyNodeState.EMPTY_NODE.builder()
            .setProperty(PRIMARY_TYPE, THING, Type.NAME)
            .setProperty("jcr:mixinTypes", List.of(MIXIN), Type.NAMES)
            .setProperty("kept", "mine");
        node.child("given").setProperty(PRIMARY_TYPE, PART, Type.NAME).setProperty(SOURCE, "tags");
        node.child("untyped");
        NodeTypeUtils.autoCreateItems(node, autocreatingRegistry(), "alice", NOW);
        return node;
    }

    /**
     * A registry where {@code x:Thing} autocreates a range of properties and an {@code operand} child of type
     * {@code x:Part}, and the mixin autocreates one more property.
     */
    private NodeState autocreatingRegistry()
    {
        final NodeBuilder root = EmptyNodeState.EMPTY_NODE.builder();
        RegisteredNodeTypes.register(root, NAMESPACES + String.join("\n",
            "<sling = 'http://sling.apache.org/jcr/sling/1.0'>",
            "[x:Part]",
            "  - source (string) = 'literal' autocreated",
            "[x:Tracked] mixin",
            "  - tracked (boolean) = 'true' autocreated",
            "[x:Thing] > mix:referenceable, mix:created, mix:lastModified",
            "  - sling:resourceType (string) = 'x/Thing' autocreated",
            "  - labels (string) = 'a', 'b' multiple autocreated",
            "  - kept (string) = 'theirs' autocreated",
            "  - unset (string) autocreated",
            "  - optional (string) = 'x'",
            "  - * (undefined)",
            "  + operand (nt:base)",
            "  + operand (x:Part) = x:Part autocreated",
            "  + anonymous (nt:base) autocreated",
            "  + manual (x:Part) = x:Part",
            "  + * (nt:base) = nt:unstructured",
            ""));
        return NodeTypeUtils.registry(root.getNodeState());
    }
}
