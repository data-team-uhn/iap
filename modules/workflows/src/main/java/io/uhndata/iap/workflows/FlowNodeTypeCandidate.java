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

import org.apache.commons.lang3.StringUtils;
import org.apache.jackrabbit.oak.spi.state.NodeState;

import io.uhndata.iap.utils.NodeTypeRegistry;

/**
 * The part of a {@code wf:FlowNodeType} vocabulary entry that decides which BPMN elements it matches, and whether
 * they can be stored.
 *
 * @param path the entry's path under {@code /WorkflowTypes}, e.g. {@code StartEvent}
 * @param xmlElement the local name of the BPMN element it matches
 * @param xmlChildElement the local name of a BPMN child element a matching element must carry, or {@code null} if
 *            the entry requires none
 * @param xmlExtensionElement the local name of the IAP extension element a matching element must carry, or
 *            {@code null} if the entry requires none
 * @param priority how specific this entry is; the highest matching entry wins
 * @param identifier the entry's {@code jcr:uuid}, which a stored node points back at
 * @param jcrNodeType the node type a matching element is stored as, or {@code null} if the entry names none that a
 *            flow node or a sequence flow can have
 * @version $Id$
 * @since 0.1.0
 */
record FlowNodeTypeCandidate(String path, String xmlElement, String xmlChildElement, String xmlExtensionElement,
    long priority, String identifier, String jcrNodeType)
{
    /** Names the node type to store what is declared as, on an entry and on a structured parameter. */
    static final String JCR_NODE_TYPE_PROPERTY = "jcrNodeType";

    private static final String XML_ELEMENT_PROPERTY = "xmlElement";

    private static final String XML_CHILD_ELEMENT_PROPERTY = "xmlChildElement";

    private static final String XML_EXTENSION_ELEMENT_PROPERTY = "xmlExtensionElement";

    private static final String PRIORITY_PROPERTY = "priority";

    private static final String JCR_UUID_PROPERTY = "jcr:uuid";

    /**
     * Reads an entry.
     *
     * @param path the entry's path under {@code /WorkflowTypes}
     * @param entry the {@code wf:FlowNodeType} node
     * @param nodeTypes the node types registered in the same repository state
     * @return the entry, or {@code null} when it names no element to match
     */
    static FlowNodeTypeCandidate of(final String path, final NodeState entry, final NodeTypeRegistry nodeTypes)
    {
        final String xmlElement = entry.getString(XML_ELEMENT_PROPERTY);
        if (xmlElement == null) {
            return null;
        }
        final String jcrNodeType = entry.getString(JCR_NODE_TYPE_PROPERTY);
        return new FlowNodeTypeCandidate(path, WorkflowDefinitionUtils.localName(xmlElement),
            localNameOrNull(entry.getString(XML_CHILD_ELEMENT_PROPERTY)),
            localNameOrNull(entry.getString(XML_EXTENSION_ELEMENT_PROPERTY)), entry.getLong(PRIORITY_PROPERTY),
            entry.getString(JCR_UUID_PROPERTY),
            WorkflowDefinitionUtils.canStoreFlow(jcrNodeType, nodeTypes) ? jcrNodeType : null);
    }

    /**
     * The entry's node name.
     *
     * @return the last step of its path
     */
    String name()
    {
        return this.path.substring(this.path.lastIndexOf('/') + 1);
    }

    /**
     * Whether an element matching this entry can be stored: the entry has the node type and the identity a stored
     * node needs.
     *
     * @return {@code false} for an entry to pass over
     */
    boolean usable()
    {
        return this.jcrNodeType != null && StringUtils.isNotBlank(this.identifier);
    }

    /**
     * Whether an element carries everything this entry requires.
     *
     * @param signature the signature of an element of the kind this entry matches
     * @return {@code true} if the entry matches it
     */
    boolean accepts(final ElementSignature signature)
    {
        return (this.xmlChildElement == null || signature.children().contains(this.xmlChildElement))
            && (this.xmlExtensionElement == null || signature.extensions().contains(this.xmlExtensionElement));
    }

    private static String localNameOrNull(final String qualifiedName)
    {
        return qualifiedName == null ? null : WorkflowDefinitionUtils.localName(qualifiedName);
    }
}
