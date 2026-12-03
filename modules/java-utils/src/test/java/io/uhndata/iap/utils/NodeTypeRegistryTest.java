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
import java.util.OptionalInt;
import java.util.stream.Collectors;
import java.util.stream.StreamSupport;

import javax.jcr.PropertyType;
import javax.jcr.RepositoryException;
import javax.jcr.version.OnParentVersionAction;

import org.apache.jackrabbit.oak.api.PropertyState;
import org.apache.jackrabbit.oak.api.Type;
import org.apache.jackrabbit.oak.plugins.memory.EmptyNodeState;
import org.apache.jackrabbit.oak.plugins.memory.PropertyStates;
import org.apache.jackrabbit.oak.spi.state.NodeBuilder;
import org.apache.jackrabbit.oak.spi.state.NodeState;
import org.apache.jackrabbit.util.ISO8601;
import org.junit.jupiter.api.Test;

import io.uhndata.iap.utils.NodeTypeRegistry.Acceptance;
import io.uhndata.iap.utils.testing.RegisteredNodeTypes;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link NodeTypeRegistry}.
 *
 * @version $Id$
 * @since 0.1.0
 */
class NodeTypeRegistryTest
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

    private static final String STRICT = "x:Strict";

    private static final String LOOSE = "x:Loose";

    private static final String GONE = "x:Gone";

    private static final String LABEL = "label";

    private static final String NOTE = "note";

    private static final String NT_UNSTRUCTURED = "nt:unstructured";

    private static final String PRIMARY_TYPE = "jcr:primaryType";

    private static final Calendar NOW = Calendar.getInstance();

    /**
     * A registry knowing a version that is an entity, a mixin that is trackable, a type that defines its items by
     * name and one that takes anything, and types with and without what they make mandatory.
     */
    private NodeTypeRegistry registry()
    {
        final NodeBuilder root = EmptyNodeState.EMPTY_NODE.builder();
        RegisteredNodeTypes.register(root, NAMESPACES + String.join("\n",
            "[data:Entity]",
            "[x:Version] > data:Entity",
            "[x:Trackable] mixin",
            "[x:Tracked] > x:Trackable mixin",
            "[x:Abstract] abstract",
            "[x:Strict]",
            "  - label (string) ignore",
            "  + note (x:Version) ignore",
            "[x:Loose]",
            "  - * (undefined)",
            "  + * (nt:base) = nt:unstructured",
            "[x:Complete]",
            "  - stamp (string) = 's' mandatory autocreated",
            "[x:Incomplete]",
            "  - required (string) mandatory",
            ""));
        return RegisteredNodeTypes.registries().of(root.getNodeState());
    }

    @Test
    void knowsTheTypesItRegisters()
    {
        final NodeTypeRegistry registry = registry();

        assertTrue(registry.isRegistered(VERSION));
        assertFalse(registry.isRegistered(GONE));
        assertFalse(registry.isRegistered(null));
        assertFalse(registry.isRegistered(" "));
    }

    @Test
    void aTypeIsOrExtendsItselfAndItsSupertypes()
    {
        final NodeTypeRegistry registry = registry();

        assertTrue(registry.isOrExtends(VERSION, VERSION));
        assertTrue(registry.isOrExtends(VERSION, ENTITY));
        assertFalse(registry.isOrExtends(VERSION, TRACKABLE));
        assertFalse(registry.isOrExtends(GONE, ENTITY));
        assertFalse(registry.isOrExtends(null, ENTITY));
    }

    @Test
    void aNodeIsOfTypeByItsPrimaryTypeOrAMixin()
    {
        final NodeTypeRegistry registry = registry();
        final NodeState node = EmptyNodeState.EMPTY_NODE.builder()
            .setProperty(PRIMARY_TYPE, VERSION, Type.NAME)
            .setProperty("jcr:mixinTypes", List.of(MIXIN), Type.NAMES)
            .getNodeState();

        assertTrue(registry.isOfType(node, ENTITY));
        assertTrue(registry.isOfType(node, TRACKABLE));
        assertFalse(registry.isOfType(node, "x:Other"));
        assertFalse(registry.isOfType(EmptyNodeState.EMPTY_NODE, ENTITY));
    }

    @Test
    void onlyARegisteredConcreteTypeCanBeAPrimaryType()
    {
        final NodeTypeRegistry registry = registry();

        assertTrue(registry.canBePrimaryType(VERSION));
        assertFalse(registry.canBePrimaryType("x:Abstract"));
        assertFalse(registry.canBePrimaryType(MIXIN));
        assertFalse(registry.canBePrimaryType(GONE));
    }

    @Test
    void tellsWhetherATypeAutocreatesWhatItMakesMandatory()
    {
        final NodeTypeRegistry registry = registry();

        assertTrue(registry.autocreatesEveryMandatoryItem("x:Complete"));
        assertFalse(registry.autocreatesEveryMandatoryItem("x:Incomplete"));
        assertFalse(registry.autocreatesEveryMandatoryItem(GONE));
        assertFalse(registry.autocreatesEveryMandatoryItem(""));
        assertFalse(registry.autocreatesEveryMandatoryItem(null));
    }

    @Test
    void tellsWhetherATypeDefinesAPropertyByName()
    {
        final NodeTypeRegistry registry = registry();

        assertTrue(registry.declaresProperty(STRICT, LABEL));
        assertFalse(registry.declaresProperty(LOOSE, LABEL));
        assertFalse(registry.declaresProperty(GONE, LABEL));
    }

    @Test
    void tellsHowATypeTakesAProperty()
    {
        final NodeTypeRegistry registry = registry();

        assertEquals(Acceptance.BY_NAME, registry.acceptsProperty(STRICT, LABEL, PropertyType.STRING, false));
        assertEquals(Acceptance.NOT_AT_ALL, registry.acceptsProperty(STRICT, LABEL, PropertyType.STRING, true));
        assertEquals(Acceptance.BY_RESIDUAL, registry.acceptsProperty(LOOSE, LABEL, PropertyType.STRING, false));
        assertEquals(Acceptance.NOT_AT_ALL, registry.acceptsProperty(GONE, LABEL, PropertyType.STRING, false));
    }

    @Test
    void tellsWhetherATypeDefinesAChildByName()
    {
        final NodeTypeRegistry registry = registry();

        assertTrue(registry.declaresChild(STRICT, NOTE));
        assertFalse(registry.declaresChild(LOOSE, NOTE));
        assertFalse(registry.declaresChild(GONE, NOTE));
    }

    @Test
    void tellsHowATypeTakesAChild()
    {
        final NodeTypeRegistry registry = registry();

        assertEquals(Acceptance.BY_NAME, registry.acceptsChild(STRICT, NOTE, VERSION));
        assertEquals(Acceptance.NOT_AT_ALL, registry.acceptsChild(STRICT, NOTE, NT_UNSTRUCTURED));
        assertEquals(Acceptance.BY_RESIDUAL, registry.acceptsChild(LOOSE, NOTE, NT_UNSTRUCTURED));
        assertEquals(Acceptance.NOT_AT_ALL, registry.acceptsChild(STRICT, NOTE, GONE));
        assertEquals(Acceptance.NOT_AT_ALL, registry.acceptsChild(GONE, NOTE, VERSION));
    }

    @Test
    void readsWhatAVersionDoesWithAProperty()
    {
        final NodeTypeRegistry registry = registry();
        final NodeState node = EmptyNodeState.EMPTY_NODE.builder().setProperty(PRIMARY_TYPE, STRICT, Type.NAME)
            .getNodeState();

        assertEquals(OptionalInt.of(OnParentVersionAction.IGNORE),
            registry.onParentVersion(node, PropertyStates.createProperty(LABEL, "l")));
        assertEquals(OptionalInt.empty(), registry.onParentVersion(node, PropertyStates.createProperty("other", "o")));
    }

    @Test
    void readsWhatAVersionDoesWithAChild()
    {
        final NodeTypeRegistry registry = registry();
        final NodeState parent = EmptyNodeState.EMPTY_NODE.builder().setProperty(PRIMARY_TYPE, STRICT, Type.NAME)
            .getNodeState();
        final NodeState note = EmptyNodeState.EMPTY_NODE.builder().setProperty(PRIMARY_TYPE, VERSION, Type.NAME)
            .getNodeState();

        assertEquals(OptionalInt.of(OnParentVersionAction.IGNORE), registry.onParentVersion(parent, NOTE, note));
        assertEquals(OptionalInt.empty(), registry.onParentVersion(parent, "stray", note));
    }

    @Test
    void fillsInASingleValuedDefault() throws RepositoryException
    {
        assertEquals("x/Thing", filled().getString("sling:resourceType"));
    }

    @Test
    void fillsInAMultiValuedDefault() throws RepositoryException
    {
        assertEquals(List.of("a", "b"), filled().getProperty("labels").getValue(Type.STRINGS));
    }

    @Test
    void keepsAValueTheNodeAlreadyHas() throws RepositoryException
    {
        assertEquals("mine", filled().getString("kept"));
    }

    @Test
    void fillsInWhatAMixinAutocreates() throws RepositoryException
    {
        assertTrue(filled().getBoolean("tracked"));
    }

    @Test
    void givesTheNodeAnIdentifier() throws RepositoryException
    {
        assertEquals(36, filled().getString("jcr:uuid").length());
    }

    @Test
    void recordsWhenAndByWhomTheNodeWasCreated() throws RepositoryException
    {
        final NodeBuilder node = filled();

        assertEquals(ISO8601.format(NOW), node.getProperty("jcr:created").getValue(Type.DATE));
        assertEquals("alice", node.getString("jcr:createdBy"));
    }

    @Test
    void givesNoValueForAMissingDefault() throws RepositoryException
    {
        final NodeBuilder node = filled();

        assertFalse(node.hasProperty("unset"));
    }

    @Test
    void appliesNoDefinitionThatDoesNotAutocreate() throws RepositoryException
    {
        assertFalse(filled().hasProperty("optional"));
    }

    @Test
    void createsAChildTheTypeAutocreatesAndFillsItIn() throws RepositoryException
    {
        final NodeBuilder node = filled();

        assertEquals(PART, node.getChildNode(OPERAND).getName(PRIMARY_TYPE));
        assertEquals("literal", node.getChildNode(OPERAND).getString(SOURCE));
    }

    @Test
    void keepsAChildTheNodeAlreadyHas() throws RepositoryException
    {
        assertEquals("tags", filled().getChildNode("given").getString(SOURCE));
    }

    @Test
    void createsNoChildThatDoesNotAutocreateOrHasNoName() throws RepositoryException
    {
        final NodeBuilder node = filled();

        assertFalse(node.hasChildNode("manual"));
        assertFalse(node.hasChildNode("anonymous"));
    }

    @Test
    void recordsNobodyWithNoUser() throws RepositoryException
    {
        final NodeBuilder node = EmptyNodeState.EMPTY_NODE.builder().setProperty(PRIMARY_TYPE, THING, Type.NAME);

        autocreatingRegistry().autoCreateItems(node, null, Calendar.getInstance());

        assertEquals("", node.getString("jcr:lastModifiedBy"));
    }

    @Test
    void fillingTwiceChangesNothing() throws RepositoryException
    {
        final NodeTypeRegistry registry = autocreatingRegistry();
        final NodeBuilder node = EmptyNodeState.EMPTY_NODE.builder().setProperty(PRIMARY_TYPE, THING, Type.NAME);
        registry.autoCreateItems(node, "alice", Calendar.getInstance());
        final NodeState once = node.getNodeState();

        registry.autoCreateItems(node, "bob", Calendar.getInstance());

        assertEquals(once, node.getNodeState());
    }

    @Test
    void fillsNothingInOnANodeOfATypeNotRegistered() throws RepositoryException
    {
        final NodeBuilder node = EmptyNodeState.EMPTY_NODE.builder().setProperty(PRIMARY_TYPE, GONE, Type.NAME);

        autocreatingRegistry().autoCreateItems(node, "alice", NOW);

        assertEquals(List.of(PRIMARY_TYPE), names(node.getNodeState()));
    }

    private static List<String> names(final NodeState node)
    {
        return StreamSupport.stream(node.getProperties().spliterator(), false).map(PropertyState::getName)
            .collect(Collectors.toList());
    }

    /** A node of a type autocreating one of everything, with a mixin, a value and a child of its own, filled in. */
    private NodeBuilder filled() throws RepositoryException
    {
        final NodeBuilder node = EmptyNodeState.EMPTY_NODE.builder()
            .setProperty(PRIMARY_TYPE, THING, Type.NAME)
            .setProperty("jcr:mixinTypes", List.of(MIXIN), Type.NAMES)
            .setProperty("kept", "mine");
        node.child("given").setProperty(PRIMARY_TYPE, PART, Type.NAME).setProperty(SOURCE, "tags");
        node.child("untyped");
        autocreatingRegistry().autoCreateItems(node, "alice", NOW);
        return node;
    }

    /**
     * A registry where {@code x:Thing} autocreates a range of properties and an {@code operand} child of type
     * {@code x:Part}, and the mixin autocreates one more property.
     */
    private NodeTypeRegistry autocreatingRegistry()
    {
        return RegisteredNodeTypes.registries().of(autocreatingRoot().getNodeState());
    }

    private NodeBuilder autocreatingRoot()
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
        return root;
    }
}
