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
package io.uhndata.iap.entities.nodetypes;

import java.util.OptionalInt;
import java.util.Set;

import javax.jcr.version.OnParentVersionAction;

import org.apache.jackrabbit.oak.api.PropertyState;
import org.apache.jackrabbit.oak.spi.state.NodeState;
import org.jetbrains.annotations.NotNull;

import io.uhndata.iap.utils.NodeTypeRegistry;

/**
 * Answers the node type questions that decide what a change modifies, from the node types of the state a commit
 * leaves.
 *
 * <p>Whether an item is part of a node's content follows its definition's {@code onParentVersion}. A version of the
 * node leaves out what is {@code IGNORE} or {@code COMPUTE}, so neither is content. The definition is the one Oak
 * chooses for the item.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
public final class NodeTypeRules
{
    private static final String ENTITY_TYPE = "data:Entity";

    private static final String LAST_MODIFIED_MIXIN = "mix:lastModified";

    private static final String PRIMARY_TYPE_PROPERTY = "jcr:primaryType";

    /** The {@code onParentVersion} actions under which a version does not keep the value it finds. */
    private static final Set<Integer> UNVERSIONED_ACTIONS =
        Set.of(OnParentVersionAction.IGNORE, OnParentVersionAction.COMPUTE);

    /** The {@code onParentVersion} action of a value worked out from elsewhere. */
    private static final Set<Integer> COMPUTED_ACTIONS = Set.of(OnParentVersionAction.COMPUTE);

    private final NodeTypeRegistry nodeTypes;

    /**
     * Constructor.
     *
     * @param nodeTypes the node types of the state the commit leaves
     */
    public NodeTypeRules(@NotNull final NodeTypeRegistry nodeTypes)
    {
        this.nodeTypes = nodeTypes;
    }

    /**
     * Whether a node is an entity, a standalone record whose parts are its content.
     *
     * @param node the node to check
     * @return {@code true} if its primary type is {@code data:Entity} or a subtype of it
     */
    public boolean isEntity(@NotNull final NodeState node)
    {
        return this.nodeTypes.isOrExtends(node.getName(PRIMARY_TYPE_PROPERTY), ENTITY_TYPE);
    }

    /**
     * Whether a node records when it was last modified, through its primary type or a mixin.
     *
     * @param node the node to check
     * @return {@code true} if one of its types is {@code mix:lastModified} or a subtype of it
     */
    public boolean tracksModifications(@NotNull final NodeState node)
    {
        return this.nodeTypes.isOfType(node, LAST_MODIFIED_MIXIN);
    }

    /**
     * Whether a property is left out of its node's content.
     *
     * @param node the node holding the property
     * @param property the property, as it was before the commit if the commit removes it
     * @return {@code true} if its definition does not keep it in a version
     */
    public boolean isUnversionedProperty(@NotNull final NodeState node, @NotNull final PropertyState property)
    {
        return isOneOf(this.nodeTypes.onParentVersion(node, property), UNVERSIONED_ACTIONS);
    }

    /**
     * Whether a property holds a value worked out from elsewhere, such as the tags a node derives from its
     * surroundings.
     *
     * @param node the node holding the property
     * @param property the property, as it was before the commit if the commit removes it
     * @return {@code true} if its definition declares {@code COMPUTE}
     */
    public boolean isComputedProperty(@NotNull final NodeState node, @NotNull final PropertyState property)
    {
        return isOneOf(this.nodeTypes.onParentVersion(node, property), COMPUTED_ACTIONS);
    }

    /**
     * Whether a child node is left out of its parent's content.
     *
     * @param parent the parent node
     * @param name the child's node name
     * @param child the child node, as it was before the commit if the commit removes it
     * @return {@code true} if its definition does not keep it in a version
     */
    public boolean isUnversionedChild(@NotNull final NodeState parent, @NotNull final String name,
        @NotNull final NodeState child)
    {
        return isOneOf(this.nodeTypes.onParentVersion(parent, name, child), UNVERSIONED_ACTIONS);
    }

    /** Whether there is a definition, and it takes one of these actions. */
    private static boolean isOneOf(final OptionalInt action, final Set<Integer> actions)
    {
        return action.isPresent() && actions.contains(action.getAsInt());
    }
}
