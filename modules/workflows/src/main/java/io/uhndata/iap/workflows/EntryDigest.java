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

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.stream.StreamSupport;

import org.apache.commons.codec.binary.Hex;
import org.apache.commons.codec.digest.DigestUtils;
import org.apache.jackrabbit.oak.api.PropertyState;
import org.apache.jackrabbit.oak.api.Type;
import org.apache.jackrabbit.oak.spi.state.ChildNodeEntry;
import org.apache.jackrabbit.oak.spi.state.NodeState;

import io.uhndata.iap.entities.models.Entity;

/**
 * A hash of what a vocabulary entry says, which changes whenever the entry or anything declared under it is edited.
 *
 * <p>It covers the properties and the descendants of the entry, in name order. It leaves out what the repository
 * and the platform keep about any node: its stamps, revision, version history and access control. Of the
 * {@code jcr:} properties, only the node types count.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
final class EntryDigest
{
    private static final Set<String> NODE_TYPE_PROPERTIES = Set.of("jcr:primaryType", "jcr:mixinTypes");

    private static final List<String> REPOSITORY_PREFIXES = List.of(":", "jcr:", "rep:");

    /** Closes a node, so that its children cannot be read as its siblings. */
    private static final String END_OF_NODE = "/";

    private final MessageDigest digest = DigestUtils.getSha256Digest();

    private final String value;

    /**
     * Reads an entry.
     *
     * @param entry the {@code wf:FlowNodeType} node
     */
    EntryDigest(final NodeState entry)
    {
        addContent(entry);
        this.value = Hex.encodeHexString(this.digest.digest());
    }

    /**
     * The hash.
     *
     * @return a SHA-256 hash, in hexadecimal
     */
    String value()
    {
        return this.value;
    }

    private void addContent(final NodeState node)
    {
        StreamSupport.stream(node.getProperties().spliterator(), false)
            .filter(property -> isContent(property.getName()))
            .sorted(Comparator.comparing(PropertyState::getName))
            .forEach(this::addProperty);
        StreamSupport.stream(node.getChildNodeEntries().spliterator(), false)
            .filter(child -> !isRepositoryName(child.getName()))
            .sorted(Comparator.comparing(ChildNodeEntry::getName))
            .forEach(child -> {
                add(child.getName());
                addContent(child.getNodeState());
            });
        add(END_OF_NODE);
    }

    private void addProperty(final PropertyState property)
    {
        add(property.getName());
        add(property.isArray() ? "multiple" : "single");
        add(String.valueOf(property.count()));
        property.getValue(Type.STRINGS).forEach(this::add);
    }

    /** Adds one piece, prefixed with its length so that no two pieces run together. */
    private void add(final String piece)
    {
        this.digest.update((piece.length() + ":" + piece).getBytes(StandardCharsets.UTF_8));
    }

    private static boolean isContent(final String propertyName)
    {
        return NODE_TYPE_PROPERTIES.contains(propertyName)
            || !isRepositoryName(propertyName) && !Entity.REVISION_PROPERTY.equals(propertyName);
    }

    private static boolean isRepositoryName(final String name)
    {
        return REPOSITORY_PREFIXES.stream().anyMatch(name::startsWith);
    }
}
