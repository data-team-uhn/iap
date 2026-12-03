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

import java.util.Arrays;
import java.util.Calendar;
import java.util.Objects;
import java.util.Optional;
import java.util.OptionalInt;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;

import javax.jcr.RepositoryException;
import javax.jcr.Value;
import javax.jcr.nodetype.ItemDefinition;
import javax.jcr.nodetype.NodeDefinition;
import javax.jcr.nodetype.NodeType;
import javax.jcr.nodetype.PropertyDefinition;

import org.apache.jackrabbit.oak.api.PropertyState;
import org.apache.jackrabbit.oak.api.Root;
import org.apache.jackrabbit.oak.api.Tree;
import org.apache.jackrabbit.oak.api.Type;
import org.apache.jackrabbit.oak.namepath.NamePathMapper;
import org.apache.jackrabbit.oak.plugins.memory.EmptyNodeState;
import org.apache.jackrabbit.oak.plugins.memory.PropertyStates;
import org.apache.jackrabbit.oak.plugins.nodetype.ReadOnlyNodeTypeManager;
import org.apache.jackrabbit.oak.plugins.tree.TreeProvider;
import org.apache.jackrabbit.oak.spi.nodetype.EffectiveNodeType;
import org.apache.jackrabbit.oak.spi.state.NodeBuilder;
import org.apache.jackrabbit.oak.spi.state.NodeState;
import org.apache.jackrabbit.util.ISO8601;
import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

/**
 * The node types of one repository state, for code that sees the repository as node states, such as a commit hook,
 * and has no JCR session to ask. It answers what a node or a node type is, what a type lets a node hold, and what it
 * gives a node by default. Every answer is Oak's, read from the registry at {@code /jcr:system/jcr:nodeTypes}.
 * {@link NodeTypeRegistries} gives one for a repository state.
 *
 * @version $Id$
 * @since 0.1.0
 */
public final class NodeTypeRegistry
{
    /**
     * How a node type takes an item of some name and type.
     *
     * @since 0.1.0
     */
    public enum Acceptance
    {
        /** A definition of the item's own name takes it. */
        BY_NAME,
        /** Only a residual definition, for any name, takes it. */
        BY_RESIDUAL,
        /** No definition takes it. */
        NOT_AT_ALL
    }

    private static final String JCR_PRIMARY_TYPE_PROPERTY = "jcr:primaryType";

    private static final String JCR_MIXIN_TYPES_PROPERTY = "jcr:mixinTypes";

    private static final String JCR_UUID_PROPERTY = "jcr:uuid";

    private static final String RESIDUAL_NAME = "*";

    /** Oak autocreates a node's types itself, from what the node is created as. */
    private static final Set<String> TYPE_PROPERTIES = Set.of(JCR_PRIMARY_TYPE_PROPERTY, JCR_MIXIN_TYPES_PROPERTY);

    /** The times a type may autocreate. Oak would give each node its own, where a batch of nodes shares one. */
    private static final Set<String> TIME_STAMPS = Set.of("jcr:created", "jcr:lastModified");

    /** The users a type may autocreate, written with the times. */
    private static final Set<String> USER_STAMPS = Set.of("jcr:createdBy", "jcr:lastModifiedBy");

    private final ReadOnlyNodeTypeManager nodeTypes;

    private final TreeProvider trees;

    /**
     * The node types registered in a repository state.
     *
     * @param root the repository state, read only
     * @param trees what makes the trees Oak's node type manager reads
     */
    public NodeTypeRegistry(@NotNull final Root root, @NotNull final TreeProvider trees)
    {
        this.nodeTypes = ReadOnlyNodeTypeManager.getInstance(root, NamePathMapper.DEFAULT);
        this.trees = trees;
    }

    /**
     * Whether a node type is registered.
     *
     * @param type the name of the node type, or {@code null}
     * @return {@code false} for a {@code null} or blank name, or a type not registered
     */
    public boolean isRegistered(@Nullable final String type)
    {
        return nodeType(type).isPresent();
    }

    /**
     * Whether a node type is the wanted one or extends it.
     *
     * @param type the name of the node type to check, or {@code null}, which is of no type
     * @param wanted the node type it should be or extend
     * @return {@code false} for a {@code null} type, or one not registered that is not {@code wanted} itself
     */
    public boolean isOrExtends(@Nullable final String type, @NotNull final String wanted)
    {
        return type != null && this.nodeTypes.isNodeType(type, wanted);
    }

    /**
     * Whether a node is of the wanted type, or a subtype of it, by its primary type or any of its mixins.
     *
     * @param node the node to check
     * @param wanted the node type it should have
     * @return {@code true} if one of the node's types is or extends {@code wanted}
     */
    public boolean isOfType(@NotNull final NodeState node, @NotNull final String wanted)
    {
        return this.nodeTypes.isNodeType(node.getName(JCR_PRIMARY_TYPE_PROPERTY),
            () -> node.getNames(JCR_MIXIN_TYPES_PROPERTY), wanted);
    }

    /**
     * Whether a node type can be the primary type of a node: it is registered, and neither abstract nor a mixin.
     *
     * @param type the name of the node type, or {@code null}
     * @return {@code false} for a type not registered
     */
    public boolean canBePrimaryType(@Nullable final String type)
    {
        return nodeType(type).filter(found -> !found.isAbstract() && !found.isMixin()).isPresent();
    }

    /**
     * Whether a node type autocreates every item it makes mandatory, so a node of the type is complete as soon as it
     * is created.
     *
     * @param type the name of a type that can be a node's primary type, or {@code null}
     * @return {@code false} if a mandatory property or child node has to be supplied, or the type is not
     *         registered
     */
    public boolean autocreatesEveryMandatoryItem(@Nullable final String type)
    {
        return effectiveType(type).filter(effective -> Stream.concat(
            stream(effective.getMandatoryPropertyDefinitions()), stream(effective.getMandatoryNodeDefinitions()))
            .allMatch(ItemDefinition::isAutoCreated)).isPresent();
    }

    /**
     * Whether a node type, or a type it extends, defines a property of this name.
     *
     * @param type the name of the node type, or {@code null}
     * @param name the property's name
     * @return {@code false} for a type not registered, or one whose only definitions that could apply are residual
     */
    public boolean declaresProperty(@Nullable final String type, @NotNull final String name)
    {
        return effectiveType(type).filter(effective -> effective.getNamedPropertyDefinitions(name).iterator()
            .hasNext()).isPresent();
    }

    /**
     * How a node of a type takes a property, by the definition Oak would choose for it.
     *
     * @param type the name of the node's type, or {@code null}
     * @param name the property's name
     * @param propertyType the {@link javax.jcr.PropertyType} the value is stored as
     * @param multiple whether the property holds a list
     * @return {@link Acceptance#NOT_AT_ALL} for a type not registered as well
     */
    @NotNull
    public Acceptance acceptsProperty(@Nullable final String type, @NotNull final String name, final int propertyType,
        final boolean multiple)
    {
        return effectiveType(type).map(effective -> acceptance(() -> effective.getPropertyDefinition(name, multiple,
            propertyType, true))).orElse(Acceptance.NOT_AT_ALL);
    }

    /**
     * Whether a node type, or a type it extends, defines a child node of this name.
     *
     * @param type the name of the node type, or {@code null}
     * @param name the child's name
     * @return {@code false} for a type not registered, or one whose only definitions that could apply are residual
     */
    public boolean declaresChild(@Nullable final String type, @NotNull final String name)
    {
        return effectiveType(type).filter(effective -> effective.getNamedNodeDefinitions(name).iterator().hasNext())
            .isPresent();
    }

    /**
     * How a node of a type takes a child node, by the definition Oak would choose for it.
     *
     * @param type the name of the node's type, or {@code null}
     * @param name the child's name
     * @param childType the name of the child's primary type
     * @return {@link Acceptance#NOT_AT_ALL} for a type not registered as well
     */
    @NotNull
    public Acceptance acceptsChild(@Nullable final String type, @NotNull final String name,
        @NotNull final String childType)
    {
        final Optional<EffectiveNodeType> child = effectiveType(childType);
        return effectiveType(type).flatMap(effective -> child.map(
            childEffective -> acceptance(() -> effective.getNodeDefinition(name, childEffective))))
            .orElse(Acceptance.NOT_AT_ALL);
    }

    /**
     * What a version of a node does with one of its properties, by the definition Oak chooses for it.
     *
     * @param node the node holding the property
     * @param property the property
     * @return a {@link javax.jcr.version.OnParentVersionAction} value; empty if no definition applies, or the node's
     *         types are not registered
     */
    @NotNull
    public OptionalInt onParentVersion(@NotNull final NodeState node, @NotNull final PropertyState property)
    {
        final Tree tree = this.trees.createReadOnlyTree(node);
        return onParentVersion(() -> this.nodeTypes.getDefinition(tree, property, true));
    }

    /**
     * What a version of a node does with one of its children, by the definition Oak chooses for it.
     *
     * @param parent the parent node
     * @param name the child's node name
     * @param child the child node
     * @return a {@link javax.jcr.version.OnParentVersionAction} value; empty if no definition applies, or the nodes'
     *         types are not registered
     */
    @NotNull
    public OptionalInt onParentVersion(@NotNull final NodeState parent, @NotNull final String name,
        @NotNull final NodeState child)
    {
        final Tree tree = this.trees.createReadOnlyTree(parent);
        return onParentVersion(() -> this.nodeTypes.getDefinition(tree, this.trees.createReadOnlyTree(tree, name,
            child)));
    }

    /**
     * Fills in the properties and child nodes that a node's types autocreate, on the node and every node below it.
     * The JCR API does this for a node it creates, but a node written straight into a commit's {@link NodeBuilder}
     * gets nothing. A commit editor writing new content calls this once it is written, so a node type's defaults
     * apply without the content restating them. What a node already has is left alone, so filling the same subtree
     * twice changes nothing.
     *
     * @param node the root of the subtree to fill in
     * @param userId who to record as {@code jcr:createdBy} and {@code jcr:lastModifiedBy}, or {@code null} to record
     *            an empty name
     * @param now what to record as {@code jcr:created} and {@code jcr:lastModified}
     * @throws RepositoryException if a default value Oak registered cannot be read
     */
    public void autoCreateItems(@NotNull final NodeBuilder node, @Nullable final String userId,
        @NotNull final Calendar now) throws RepositoryException
    {
        fill(node, new Stamp(Objects.toString(userId, ""), ISO8601.format(now)));
    }

    private void fill(final NodeBuilder node, final Stamp stamp) throws RepositoryException
    {
        final Optional<EffectiveNodeType> effective = effectiveTypeOf(node.getNodeState());
        if (effective.isPresent()) {
            for (final PropertyDefinition definition : effective.get().getAutoCreatePropertyDefinitions()) {
                fillProperty(node, definition, stamp);
            }
            for (final NodeDefinition definition : effective.get().getAutoCreateNodeDefinitions()) {
                fillChild(node, definition);
            }
        }
        for (final String child : node.getChildNodeNames()) {
            fill(node.getChildNode(child), stamp);
        }
    }

    private static void fillProperty(final NodeBuilder node, final PropertyDefinition definition, final Stamp stamp)
        throws RepositoryException
    {
        final String name = definition.getName();
        if (TYPE_PROPERTIES.contains(name) || node.hasProperty(name)) {
            return;
        }
        if (JCR_UUID_PROPERTY.equals(name)) {
            node.setProperty(name, UUID.randomUUID().toString());
        } else if (stamp.isStamp(name)) {
            node.setProperty(stamp.of(name));
        } else {
            final Value[] defaults = Objects.requireNonNullElse(definition.getDefaultValues(), new Value[0]);
            if (defaults.length > 0) {
                node.setProperty(definition.isMultiple() ? PropertyStates.createProperty(name, Arrays.asList(defaults))
                    : PropertyStates.createProperty(name, defaults[0]));
            }
        }
    }

    private static void fillChild(final NodeBuilder node, final NodeDefinition definition)
    {
        final String type = definition.getDefaultPrimaryTypeName();
        if (type != null && !node.hasChildNode(definition.getName())) {
            node.child(definition.getName()).setProperty(JCR_PRIMARY_TYPE_PROPERTY, type, Type.NAME);
        }
    }

    private Optional<NodeType> nodeType(final String type)
    {
        if (type == null || type.isBlank()) {
            return Optional.empty();
        }
        try {
            return Optional.of(this.nodeTypes.getNodeType(type));
        } catch (final RepositoryException e) {
            return Optional.empty();
        }
    }

    /** The effective type of a node of this primary type, its supertypes' definitions included. */
    private Optional<EffectiveNodeType> effectiveType(final String type)
    {
        if (type == null || type.isBlank()) {
            return Optional.empty();
        }
        return effectiveTypeOf(EmptyNodeState.EMPTY_NODE.builder()
            .setProperty(JCR_PRIMARY_TYPE_PROPERTY, type, Type.NAME).getNodeState());
    }

    /** The effective type of a node; none when one of its types is not registered. */
    private Optional<EffectiveNodeType> effectiveTypeOf(final NodeState node)
    {
        try {
            return Optional.of(this.nodeTypes.getEffectiveNodeType(this.trees.createReadOnlyTree(node)));
        } catch (final RepositoryException e) {
            return Optional.empty();
        }
    }

    private static Acceptance acceptance(final DefinitionLookup lookup)
    {
        try {
            return RESIDUAL_NAME.equals(lookup.find().getName()) ? Acceptance.BY_RESIDUAL : Acceptance.BY_NAME;
        } catch (final RepositoryException e) {
            return Acceptance.NOT_AT_ALL;
        }
    }

    private static OptionalInt onParentVersion(final DefinitionLookup lookup)
    {
        try {
            return OptionalInt.of(lookup.find().getOnParentVersion());
        } catch (final RepositoryException e) {
            return OptionalInt.empty();
        }
    }

    private static <T> Stream<T> stream(final Iterable<T> items)
    {
        return StreamSupport.stream(items.spliterator(), false);
    }

    /**
     * Finds the definition Oak chooses for an item, failing when none applies.
     *
     * @since 0.1.0
     */
    @FunctionalInterface
    private interface DefinitionLookup
    {
        ItemDefinition find() throws RepositoryException;
    }

    /**
     * The creation and modification stamps one batch of nodes shares.
     *
     * @param userId who to record as having created or modified a node
     * @param time when, formatted as a date property
     * @since 0.1.0
     */
    private record Stamp(String userId, String time)
    {
        boolean isStamp(final String name)
        {
            return TIME_STAMPS.contains(name) || USER_STAMPS.contains(name);
        }

        PropertyState of(final String name)
        {
            return TIME_STAMPS.contains(name) ? PropertyStates.createProperty(name, this.time, Type.DATE)
                : PropertyStates.createProperty(name, this.userId);
        }
    }
}
