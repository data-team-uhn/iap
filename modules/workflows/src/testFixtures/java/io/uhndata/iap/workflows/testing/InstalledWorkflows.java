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

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.Objects;
import java.util.SortedMap;

import javax.jcr.Node;
import javax.jcr.RepositoryException;
import javax.jcr.Session;

import jakarta.json.JsonArray;
import jakarta.json.JsonNumber;
import jakarta.json.JsonObject;
import jakarta.json.JsonString;
import jakarta.json.JsonValue;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.context.SlingContextImpl;
import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

import io.uhndata.iap.workflows.api.WorkflowEngine;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.models.WorkflowVersion;

/**
 * A module's system workflows installed where the engine of {@link WorkflowPlugins#ENGINE} finds them: the
 * vocabulary under {@code /WorkflowTypes}, the definitions under {@code /SystemWorkflows}. Which one takes an event
 * is then the engine's own answer, guards, active versions, resource supertypes and contested events included.
 *
 * <p>The descriptors are written through the JCR API, so the repository's node types check them as an install
 * would. A {@code jcr:reference:} property is resolved to the node it names, as the initial content loader does.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
public final class InstalledWorkflows
{
    private static final String VOCABULARY = "WorkflowTypes";

    private static final String DEFINITIONS = "SystemWorkflows";

    private static final String PRIMARY_TYPE = "jcr:primaryType";

    private static final String REFERENCE_PREFIX = "jcr:reference:";

    private static final String UNSTRUCTURED = "nt:unstructured";

    private final SlingContextImpl context;

    private InstalledWorkflows(final SlingContextImpl context)
    {
        this.context = context;
    }

    /**
     * Writes a module's resource types, a vocabulary and a set of definitions into a context's repository, and
     * commits them.
     *
     * @param context the test's Sling context, on {@code JCR_OAK}
     * @param resourceTypes each resource type's {@code ROOT.json}, by the path it is installed at
     * @param vocabulary the vocabulary entries, by name
     * @param definitions the definition descriptors, by name
     * @return the installed definitions
     * @throws RepositoryException if the repository refuses a descriptor
     * @throws IOException if a resource type cannot be read
     */
    static InstalledWorkflows install(final SlingContextImpl context, final SortedMap<String, Path> resourceTypes,
        final SortedMap<String, JsonObject> vocabulary, final SortedMap<String, JsonObject> definitions)
        throws RepositoryException, IOException
    {
        for (final Map.Entry<String, Path> type : resourceTypes.entrySet()) {
            if (context.resourceResolver().getResource(type.getKey()) == null) {
                try (InputStream descriptor = Files.newInputStream(type.getValue())) {
                    context.load().json(descriptor, type.getKey());
                }
            }
        }
        final Session session = Objects.requireNonNull(context.resourceResolver().adaptTo(Session.class),
            "The context is backed by a JCR repository");
        final Node root = session.getRootNode();
        writeAll(vocabulary, child(root, VOCABULARY, UNSTRUCTURED));
        // Saved first, so that the definitions' references find the entries they name
        session.save();
        writeAll(definitions, child(root, DEFINITIONS, "wf:SystemWorkflowsHomepage"));
        session.save();
        return new InstalledWorkflows(context);
    }

    /**
     * The system workflow that would take an event, as the engine finds it for the context's own user.
     *
     * @param target the resource the event is aimed at, committed so that the engine's session sees it
     * @param event the event's message name, such as {@code retire}
     * @return the definition's name, or {@code null} if no system workflow takes the event
     * @throws WorkflowException if several would take it, or the engine cannot read them
     */
    @Nullable
    public String answering(@NotNull final Resource target, @NotNull final String event) throws WorkflowException
    {
        final WorkflowVersion version = Objects.requireNonNull(this.context.getService(WorkflowEngine.class),
            "The context is built with WorkflowPlugins.ENGINE").findApplicableWorkflow(target, event);
        return version == null ? null : this.context.resourceResolver().getResource(version.getPath()).getParent()
            .getName();
    }

    private static void writeAll(final SortedMap<String, JsonObject> descriptors, final Node parent)
        throws RepositoryException
    {
        for (final Map.Entry<String, JsonObject> descriptor : descriptors.entrySet()) {
            write(descriptor.getValue(), parent.addNode(descriptor.getKey(),
                descriptor.getValue().getString(PRIMARY_TYPE, UNSTRUCTURED)));
        }
    }

    private static Node child(final Node parent, final String name, final String type) throws RepositoryException
    {
        return parent.hasNode(name) ? parent.getNode(name) : parent.addNode(name, type);
    }

    /**
     * Writes a descriptor's content into the node made for it. A nested object is a child node of the type it names,
     * and everything else a property, typed the way the initial content loader types it.
     */
    private static void write(final JsonObject json, final Node node) throws RepositoryException
    {
        for (final Map.Entry<String, JsonValue> entry : json.entrySet()) {
            final String name = entry.getKey();
            final JsonValue value = entry.getValue();
            if (PRIMARY_TYPE.equals(name) || isProtected(node, name)) {
                continue;
            }
            if (value instanceof final JsonObject child) {
                // A node type may autocreate the child, as a condition does its operands
                write(child, node.hasNode(name) ? node.getNode(name)
                    : node.addNode(name, child.getString(PRIMARY_TYPE, UNSTRUCTURED)));
            } else if (name.startsWith(REFERENCE_PREFIX)) {
                node.setProperty(name.substring(REFERENCE_PREFIX.length()),
                    node.getSession().getNode(((JsonString) value).getString()));
            } else if (value instanceof final JsonArray array) {
                node.setProperty(name, array.stream().map(InstalledWorkflows::text).toArray(String[]::new));
            } else {
                setSingleValue(node, name, value);
            }
        }
    }

    /** Whether a property is one the node type wrote itself and refuses to have written, such as a creation date. */
    private static boolean isProtected(final Node node, final String name) throws RepositoryException
    {
        return !name.startsWith(REFERENCE_PREFIX) && node.hasProperty(name)
            && node.getProperty(name).getDefinition().isProtected();
    }

    private static void setSingleValue(final Node node, final String name, final JsonValue value)
        throws RepositoryException
    {
        switch (value.getValueType()) {
            case TRUE -> node.setProperty(name, true);
            case FALSE -> node.setProperty(name, false);
            case NUMBER -> {
                final JsonNumber number = (JsonNumber) value;
                if (number.isIntegral()) {
                    node.setProperty(name, number.longValue());
                } else {
                    node.setProperty(name, number.doubleValue());
                }
            }
            case NULL -> {
                // Nothing to write
            }
            default -> node.setProperty(name, text(value));
        }
    }

    private static String text(final JsonValue value)
    {
        return value instanceof final JsonString string ? string.getString() : value.toString();
    }
}
