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

import io.uhndata.iap.utils.NodeTypeRegistry;
import io.uhndata.iap.utils.NodeTypeRegistry.Acceptance;

/**
 * Decides whether the node holding a declared parameter would store it as declared. The answer depends only on the
 * vocabulary and the node types, so it is asked once per declaration, when the vocabulary is read.
 *
 * <p>The answers are Oak's own. A holder type that is not registered is left to Oak, which refuses the node
 * itself.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
final class StorageRefusals
{
    private static final String DECLARED_DIFFERENTLY_PROBLEM =
        "a parameter disagrees with the node type it is stored in";

    private static final String NOT_ALLOWED_PROBLEM = "a parameter is not allowed by the node type it is stored in";

    private final NodeTypeRegistry nodeTypes;

    /**
     * Answers against the node types of one repository state.
     *
     * @param nodeTypes the node types the vocabulary is read against
     */
    StorageRefusals(final NodeTypeRegistry nodeTypes)
    {
        this.nodeTypes = nodeTypes;
    }

    /**
     * Why a node of the holder's type would not hold a value parameter as declared, or {@code null} when it would.
     *
     * <p>One case is a property of the same name declared in another type or cardinality. Oak would not refuse the
     * value. A mismatched definition that is not mandatory gives way to a residual one, which every flow node type
     * has. The property would then have a shape its own node type rules out.</p>
     *
     * <p>The other is no definition at all, named or residual, as on a record of a strict node type. Oak would
     * refuse the property, and with it the whole save.</p>
     *
     * <p>A match is keyed by the value's own type, or by {@code UNDEFINED}, in the same cardinality.</p>
     *
     * @param holderType the node type of the node holding the value, blank when the entry declares none
     * @param name the parameter's name, which the property is named after
     * @param storageType the {@link PropertyType} the value is stored as
     * @param multiple whether the property holds a list
     * @return a problem phrase, or {@code null} when the value can be stored
     */
    String ofValue(final String holderType, final String name, final int storageType, final boolean multiple)
    {
        return refusal(holderType, this.nodeTypes.declaresProperty(holderType, name),
            this.nodeTypes.acceptsProperty(holderType, name, storageType, multiple));
    }

    /**
     * Why the node a structure is stored as could not be written, or {@code null} when it could. Oak would refuse
     * such a node, and with it the whole save.
     *
     * <p>The structure's {@code jcrNodeType} may not be registered. It may be abstract or a mixin, which no node
     * can have as its primary type. It may have a mandatory child node, or a mandatory property besides its primary
     * type, that it does not autocreate. That holds even for one a field could supply, since a field may be left out
     * or dropped.</p>
     *
     * <p>Or the holder may have no definition for a child of that name and type, named or residual. A definition
     * takes a child whose type is, or extends, every type it requires. A repeated structure is held in an
     * {@code nt:unstructured} container, which takes records of any type.</p>
     *
     * @param holderType the node type of the node holding the structure
     * @param name the parameter's name, which the structure's node is named after
     * @param recordType the node type each element is stored as
     * @param repeated whether the elements are held in a container rather than as the one child
     * @return a problem phrase, or {@code null} when the structure can be stored
     */
    String ofStructure(final String holderType, final String name, final String recordType, final boolean repeated)
    {
        final String unwritable = ofRecordType(recordType);
        if (unwritable != null) {
            return unwritable;
        }
        final String stored = repeated ? OrderedChildren.NT_UNSTRUCTURED_TYPE : recordType;
        return refusal(holderType, this.nodeTypes.declaresChild(holderType, name),
            this.nodeTypes.acceptsChild(holderType, name, stored));
    }

    /**
     * Why a holder would not take an item: a definition of the item's name that does not take it, or no definition
     * that does.
     */
    private String refusal(final String holderType, final boolean declared, final Acceptance acceptance)
    {
        if (!this.nodeTypes.isRegistered(holderType)) {
            return null;
        }
        if (declared) {
            return acceptance == Acceptance.BY_NAME ? null : DECLARED_DIFFERENTLY_PROBLEM;
        }
        return acceptance == Acceptance.NOT_AT_ALL ? NOT_ALLOWED_PROBLEM : null;
    }

    /** Why no node of a structure's own type could be written, or {@code null} when one could. */
    private String ofRecordType(final String recordType)
    {
        if (!this.nodeTypes.isRegistered(recordType)) {
            return "a structured parameter has a node type that is not registered";
        }
        if (!this.nodeTypes.canBePrimaryType(recordType)) {
            return "a structured parameter has an abstract or mixin node type";
        }
        return this.nodeTypes.autocreatesEveryMandatoryItem(recordType) ? null
            : "a structured parameter has a node type with mandatory items";
    }
}
