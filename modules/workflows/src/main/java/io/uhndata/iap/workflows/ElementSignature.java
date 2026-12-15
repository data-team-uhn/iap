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

import java.util.Collections;
import java.util.List;
import java.util.Set;
import java.util.SortedSet;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.apache.commons.lang3.StringUtils;
import org.jetbrains.annotations.NotNull;
import org.w3c.dom.Element;

/**
 * What decides which vocabulary entries a BPMN element is matched against. Elements with the same signature match
 * the same entry.
 *
 * @param element the element's local name, e.g. {@code serviceTask}
 * @param children the local names of its BPMN children, without those any element may carry
 * @param extensions the local names of the IAP elements in its {@code extensionElements}, e.g. {@code addTag}
 * @param handler the value of its {@code iap:handler} attribute, empty when it has none
 * @version $Id$
 * @since 0.1.0
 */
public record ElementSignature(@NotNull String element, @NotNull SortedSet<String> children,
    @NotNull SortedSet<String> extensions, @NotNull String handler)
{
    /** The BPMN children that never tell one kind of element from another. */
    private static final Set<String> COMMON_CHILDREN =
        Set.of("documentation", "incoming", "outgoing", WorkflowDefinitionUtils.EXTENSION_ELEMENTS);

    private static final Pattern LINE_PATTERN =
        Pattern.compile("([^|]+)\\|child:([^|]*)\\|ext:([^|]*)\\|handler:(.*)", Pattern.DOTALL);

    /**
     * Keeps read-only copies of the names.
     *
     * @param element the element's local name
     * @param children the local names of its BPMN children
     * @param extensions the local names of its IAP extension elements
     * @param handler the value of its {@code iap:handler} attribute
     */
    public ElementSignature
    {
        children = Collections.unmodifiableSortedSet(new TreeSet<>(children));
        extensions = Collections.unmodifiableSortedSet(new TreeSet<>(extensions));
    }

    /**
     * Reads an element's signature.
     *
     * @param element a child of the BPMN process
     * @return its signature
     */
    static ElementSignature of(final Element element)
    {
        final Element extensions = WorkflowDefinitionUtils.extensions(element);
        return new ElementSignature(element.getLocalName(),
            names(WorkflowDefinitionUtils.childElements(element, WorkflowDefinitionUtils.BPMN_NS)
                .filter(child -> !COMMON_CHILDREN.contains(child.getLocalName()))),
            names(extensions == null ? Stream.empty()
                : WorkflowDefinitionUtils.childElements(extensions, WorkflowDefinitionUtils.IAP_NS)),
            element.getAttributeNS(WorkflowDefinitionUtils.IAP_NS, WorkflowDefinitionUtils.HANDLER_ATTRIBUTE));
    }

    /**
     * Reads a signature back from the line {@link #toString()} wrote.
     *
     * @param line the line stored on a version, e.g. {@code serviceTask|child:|ext:addTag|handler:}
     * @return the signature
     * @throws IllegalArgumentException if the line is not in that format
     */
    @NotNull
    public static ElementSignature parse(@NotNull final String line)
    {
        final Matcher parts = LINE_PATTERN.matcher(line);
        if (!parts.matches()) {
            throw new IllegalArgumentException("Not an element signature: " + line);
        }
        return new ElementSignature(parts.group(1), listed(parts.group(2)), listed(parts.group(3)), parts.group(4));
    }

    private static SortedSet<String> listed(final String names)
    {
        return new TreeSet<>(List.of(StringUtils.split(names, ',')));
    }

    private static SortedSet<String> names(final Stream<Element> elements)
    {
        return elements.map(Element::getLocalName).collect(Collectors.toCollection(TreeSet::new));
    }

    /**
     * The signature as one line, e.g. {@code serviceTask|child:|ext:addTag|handler:}. The handler comes last because
     * it is the only part that may hold a separator.
     *
     * @return the line stored on a version
     */
    @Override
    @NotNull
    public String toString()
    {
        return this.element + "|child:" + String.join(",", this.children) + "|ext:"
            + String.join(",", this.extensions) + "|handler:" + this.handler;
    }
}
