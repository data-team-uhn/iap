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
package io.uhndata.iap.demo.intake;

import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import javax.jcr.Node;
import javax.jcr.PropertyType;
import javax.jcr.RepositoryException;
import javax.jcr.Value;
import javax.jcr.ValueFactory;

import jakarta.json.Json;
import jakarta.json.JsonArray;
import jakarta.json.JsonObject;
import jakarta.json.JsonReader;
import jakarta.json.JsonString;
import jakarta.json.JsonValue;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;

/**
 * PRETOTYPE. What the demo's mock AI knows: for each study of the demo, by the trial number its protocol's file is
 * named by, what the AI read in the protocol and what its pre-review found, as the seed has them; and the parts of a
 * submission the mock writes about.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class DemoStudies
{
    /** Who writes what the AI says. */
    static final String AI_AUTHOR = "iap-assistant";

    static final String PRIMARY_TYPE = "jcr:primaryType";

    private static final Pattern TRIAL_NUMBER = Pattern.compile("NCT\\d{8}");

    private DemoStudies()
    {
    }

    /**
     * The demo study a protocol is the protocol of, by the trial number its file is named by.
     *
     * @param protocol the protocol's document
     * @return the study as the seed has it, or {@code null} for a protocol the demo does not know
     */
    static JsonObject studyOf(final Resource protocol)
    {
        final Matcher trial = TRIAL_NUMBER.matcher(protocol.getValueMap().get("title", ""));
        if (!trial.find()) {
            return null;
        }
        try (InputStream in = DemoStudies.class.getResourceAsStream("/demo-seed/" + trial.group() + ".json")) {
            if (in == null) {
                return null;
            }
            try (JsonReader reader = Json.createReader(in)) {
                return reader.readObject();
            }
        } catch (final IOException e) {
            return null;
        }
    }

    /**
     * The submission's document fulfilling a requirement, by the requirement's name.
     *
     * @param submission the submission
     * @param requirement the requirement's name in the schema version, such as {@code protocol}
     * @return the document, or {@code null} when none was uploaded
     */
    static Resource document(final Resource submission, final String requirement)
    {
        for (final Resource child : submission.getChildren()) {
            if ("sub/Document".equals(child.getResourceType())
                && pathOf(child, "fulfills").endsWith("/" + requirement)) {
                return child;
            }
        }
        return null;
    }

    /**
     * The newest version of a document, the one the AI reads.
     *
     * @param document the document
     * @return its newest version, or {@code null} when it has none
     */
    static Resource latestVersion(final Resource document)
    {
        Resource latest = null;
        for (final Resource child : document.getChildren()) {
            if ("sub/DocumentVersion".equals(child.getResourceType())) {
                latest = child;
            }
        }
        return latest;
    }

    /**
     * The submission's answers, by the path of their question relative to the schema version.
     *
     * @param submission the submission
     * @return each answer, by question
     */
    static Map<String, Resource> answers(final Resource submission)
    {
        final String version = pathOf(submission, "schemaVersion") + "/";
        final Map<String, Resource> byQuestion = new HashMap<>();
        for (final Resource child : submission.getChildren()) {
            final String question = "sub/Answer".equals(child.getResourceType()) ? pathOf(child, "question") : "";
            if (question.startsWith(version)) {
                byQuestion.putIfAbsent(question.substring(version.length()), child);
            }
        }
        return byQuestion;
    }

    /**
     * The path of the node a reference property points at.
     *
     * @param resource the resource holding the property
     * @param property the reference property
     * @return the path, or an empty string when it points at nothing that can be read
     */
    static String pathOf(final Resource resource, final String property)
    {
        final Node node = resource.adaptTo(Node.class);
        try {
            return node != null && node.hasProperty(property) ? node.getProperty(property).getNode().getPath() : "";
        } catch (final RepositoryException e) {
            return "";
        }
    }

    /**
     * A node by its identifier, as a weak reference holds it.
     *
     * @param near any resource of the same session
     * @param identifier the node's identifier
     * @return the node's resource, or {@code null} when it is gone
     */
    static Resource byIdentifier(final Resource near, final String identifier)
    {
        final Node node = near.adaptTo(Node.class);
        try {
            return node == null ? null
                : near.getResourceResolver().getResource(node.getSession().getNodeByIdentifier(identifier).getPath());
        } catch (final RepositoryException e) {
            return null;
        }
    }

    /**
     * Points a property at other resources by weak references, as quotes and comments point at what they are about.
     *
     * @param holder the resource holding the property
     * @param property the property
     * @param targets what it points at, each referenceable
     * @throws PersistenceException when the property cannot be written
     */
    static void weaklyReference(final Resource holder, final String property, final List<Resource> targets)
        throws PersistenceException
    {
        final Node node = holder.adaptTo(Node.class);
        final List<Node> nodes = targets.stream().map(one -> one.adaptTo(Node.class)).collect(Collectors.toList());
        if (node == null || nodes.contains(null)) {
            throw new PersistenceException("Cannot point " + property + " of " + holder.getPath());
        }
        try {
            final ValueFactory factory = node.getSession().getValueFactory();
            final Value[] values = new Value[nodes.size()];
            for (int i = 0; i < values.length; i++) {
                values[i] = factory.createValue(nodes.get(i), true);
            }
            if (values.length == 1 && !"subjects".equals(property)) {
                node.setProperty(property, values[0]);
            } else {
                node.setProperty(property, values, PropertyType.WEAKREFERENCE);
            }
        } catch (final RepositoryException e) {
            throw new PersistenceException("Cannot point " + property + " of " + holder.getPath(), e);
        }
    }

    /**
     * What the AI saw of an answer or a document when it checked: the answer's values, or the document's newest
     * version, to tell later whether the study team changed it. Writing what the AI read under an answer changes its
     * modification stamp, but not this.
     *
     * @param subject an answer or a document
     * @return its print
     */
    static String print(final Resource subject)
    {
        if ("sub/Document".equals(subject.getResourceType())) {
            final Resource latest = latestVersion(subject);
            return latest == null ? "" : latest.getName();
        }
        return String.join("\n", subject.getValueMap().get("value", new String[0]));
    }

    /**
     * A value as the AI states it, as the seed writes it: several values joined by semicolons, yes or no in words.
     *
     * @param value a value of the seed
     * @return the value as text
     */
    static String asText(final JsonValue value)
    {
        if (value instanceof JsonArray) {
            return ((JsonArray) value).stream().map(DemoStudies::asText).collect(Collectors.joining("; "));
        }
        if (value instanceof JsonString) {
            return ((JsonString) value).getString();
        }
        return value == JsonValue.TRUE ? "true" : value == JsonValue.FALSE ? "false" : value.toString();
    }
}
