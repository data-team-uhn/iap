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

import java.util.Objects;
import java.util.function.UnaryOperator;

import org.apache.commons.lang3.StringUtils;
import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

/**
 * The part of a {@code wf:FlowNodeType} vocabulary entry that decides which BPMN elements it matches.
 *
 * @param path the entry's path under {@code /WorkflowTypes}, e.g. {@code StartEvent}
 * @param xmlElement the local name of the BPMN element it matches
 * @param xmlChildElement the local name of a BPMN child element a matching element must carry, or {@code null} if
 *            the entry requires none
 * @param xmlExtensionElement the local name of the IAP extension element a matching element must carry, or
 *            {@code null} if the entry requires none
 * @param priority how specific this entry is; the highest matching entry wins
 * @param usable whether the entry has the node type and the identity a stored node needs
 * @param fingerprint the entry's path, identity and last modification, which changes whenever the entry does
 * @version $Id$
 * @since 0.1.0
 */
public record FlowNodeTypeCandidate(@NotNull String path, @NotNull String xmlElement,
    @Nullable String xmlChildElement, @Nullable String xmlExtensionElement, long priority, boolean usable,
    @NotNull String fingerprint)
{
    /**
     * Reads an entry from wherever its properties are stored.
     *
     * @param path the entry's path under {@code /WorkflowTypes}
     * @param properties gives the text of the entry's property of a given name, {@code null} when it has none
     * @param priority the entry's priority
     * @return the entry, or {@code null} when it names no element to match
     */
    @Nullable
    public static FlowNodeTypeCandidate of(@NotNull final String path, @NotNull final UnaryOperator<String> properties,
        final long priority)
    {
        final String xmlElement = properties.apply("xmlElement");
        if (xmlElement == null) {
            return null;
        }
        final String identifier = properties.apply("jcr:uuid");
        return new FlowNodeTypeCandidate(path, WorkflowDefinitionUtils.localName(xmlElement),
            localNameOrNull(properties.apply("xmlChildElement")),
            localNameOrNull(properties.apply("xmlExtensionElement")), priority,
            StringUtils.isNoneBlank(properties.apply("jcrNodeType"), identifier),
            path + "@" + Objects.toString(identifier, "") + "@"
                + Objects.toString(properties.apply("jcr:lastModified"), ""));
    }

    /**
     * The entry's node name.
     *
     * @return the last step of its path
     */
    @NotNull
    public String name()
    {
        return this.path.substring(this.path.lastIndexOf('/') + 1);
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
