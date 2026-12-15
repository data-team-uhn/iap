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

import java.io.StringReader;

import jakarta.json.Json;
import jakarta.json.JsonNumber;
import jakarta.json.JsonObject;
import jakarta.json.JsonReader;
import jakarta.json.JsonString;
import jakarta.json.JsonValue;

import org.apache.commons.lang3.StringUtils;
import org.apache.jackrabbit.oak.spi.state.NodeBuilder;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Writes the properties a vocabulary entry gives every node of its kind, whatever the diagram says.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class FixedProperties
{
    private static final Logger LOGGER = LoggerFactory.getLogger(FixedProperties.class);

    private FixedProperties()
    {
        // Utility class, no instances allowed
    }

    /**
     * Sets the fixed property values configured in the FlowNodeType's {@code jcrProperties}, a JSON object as
     * {@code workflowTypes.cnd} declares it and as {@code FlowNodeType.getJcrProperties()} reads it. The JSON types
     * carry over: a boolean stays a boolean, an integral number a long, and a quoted value stays a string even when
     * it looks numeric.
     *
     * @param flowNodeType the vocabulary entry the node's element matched
     * @param node the node being written
     * @param problems where a defect in the entry is reported
     */
    static void apply(final FlowNodeTypeInfo flowNodeType, final NodeBuilder node, final ParseProblems problems)
    {
        final String declared = flowNodeType.jcrProperties();
        if (StringUtils.isBlank(declared)) {
            return;
        }
        final JsonObject properties;
        try (JsonReader reader = Json.createReader(new StringReader(declared))) {
            properties = reader.readObject();
        } catch (final RuntimeException e) {
            // A malformed vocabulary entry must not take the parse, or the commit, down with it
            LOGGER.warn("FlowNodeType {} in {} declares jcrProperties that are not a JSON object, ignoring them",
                flowNodeType.name(), problems.path());
            problems.reportDefect("FlowNodeType declares jcrProperties that are not a JSON object",
                problems.context().with(WorkflowDefinitionUtils.FLOW_NODE_TYPE_DETAIL, flowNodeType.name()));
            return;
        }
        properties.forEach((name, value) -> setJsonProperty(node, name, value, problems));
    }

    private static void setJsonProperty(final NodeBuilder node, final String name, final JsonValue value,
        final ParseProblems problems)
    {
        switch (value.getValueType()) {
            case TRUE -> node.setProperty(name, true);
            case FALSE -> node.setProperty(name, false);
            case NUMBER -> setNumberProperty(node, name, (JsonNumber) value);
            case STRING -> node.setProperty(name, ((JsonString) value).getString());
            default -> {
                LOGGER.warn("Ignoring jcrProperties entry {}, {} values are not supported", name,
                    value.getValueType());
                problems.reportDefect("jcrProperties entry holds an unsupported value type",
                    problems.context().with("property", name).with("valueType", value.getValueType()));
            }
        }
    }

    private static void setNumberProperty(final NodeBuilder node, final String name, final JsonNumber value)
    {
        if (value.isIntegral()) {
            node.setProperty(name, value.longValue());
        } else {
            node.setProperty(name, value.doubleValue());
        }
    }
}
