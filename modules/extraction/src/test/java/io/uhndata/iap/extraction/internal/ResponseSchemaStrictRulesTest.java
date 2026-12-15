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
package io.uhndata.iap.extraction.internal;

import java.io.StringReader;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import java.util.stream.Stream;

import jakarta.json.Json;
import jakarta.json.JsonArray;
import jakarta.json.JsonObject;
import jakarta.json.JsonString;
import jakarta.json.JsonValue;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Checks that {@link ResponseSchema} stays inside what Azure accepts, the strictest of the providers. Azure refuses
 * the whole call over one form it does not know, so no question of the call gets an answer.
 *
 * @version $Id$
 * @since 0.1.0
 */
class ResponseSchemaStrictRulesTest
{
    /** The most properties a schema may have, over all its objects. */
    private static final int MAX_PROPERTIES = 100;

    private static final Set<String> ACCEPTED_KEYWORDS = Set.of("type", "properties", "required",
        "additionalProperties", "items", "anyOf", "enum", "$ref", "$defs");

    private static final Set<String> SIMPLE_TYPES = Set.of("string", "number", "integer", "boolean", "null");

    private static final List<String> DATA_TYPES = List.of(ExtractionField.TEXT_TYPE, ExtractionField.LONG_TYPE,
        ExtractionField.DOUBLE_TYPE, ExtractionField.BOOLEAN_TYPE, ExtractionField.DATE_TYPE);

    @Test
    void keepsEveryKindOfQuestionInsideTheRules()
    {
        final List<ExtractionField> fields = Stream.of(
            DATA_TYPES.stream().map(type -> TestFields.createField("one." + type, type)),
            DATA_TYPES.stream().map(type -> TestFields.createListField("many." + type, type)),
            Stream.of(TestFields.createChoiceField("choice", TestFields.DRUG_OR_DEVICE),
                TestFields.createMultipleChoiceField("choices", TestFields.DRUG_OR_DEVICE)))
            .flatMap(kind -> kind).toList();

        final JsonObject schema = parseSchema(fields);

        assertEquals("object", schema.getString("type"));
        getAllSchemas(schema).forEach(ResponseSchemaStrictRulesTest::assertInsideTheRules);
    }

    @Test
    void keepsTheLargestCallUnderThePropertyLimit()
    {
        final JsonObject schema = parseSchema(IntStream.range(0, ExtractionPrompt.MAX_FIELDS_PER_CALL)
            .mapToObj(index -> TestFields.createTextField("question" + index)).toList());

        final int properties = getAllSchemas(schema).filter(part -> part.containsKey("properties"))
            .mapToInt(part -> part.getJsonObject("properties").size()).sum();

        assertTrue(properties <= MAX_PROPERTIES, properties + " properties");
    }

    private static JsonObject parseSchema(final List<ExtractionField> fields)
    {
        return Json.createReader(new StringReader(ResponseSchema.build(fields))).readObject();
    }

    /** The schema and every schema inside it. */
    private static Stream<JsonObject> getAllSchemas(final JsonObject schema)
    {
        final Stream<JsonValue> named = Stream.of("properties", "$defs").filter(schema::containsKey)
            .flatMap(key -> schema.getJsonObject(key).values().stream());
        final Stream<JsonValue> choices = schema.containsKey("anyOf") ? schema.getJsonArray("anyOf").stream()
            : Stream.empty();
        final Stream<JsonValue> items = Stream.ofNullable(schema.get("items"));
        return Stream.concat(Stream.of(schema), Stream.of(named, choices, items).flatMap(part -> part)
            .flatMap(part -> getAllSchemas(part.asJsonObject())));
    }

    private static void assertInsideTheRules(final JsonObject schema)
    {
        final String text = schema.toString();
        assertTrue(ACCEPTED_KEYWORDS.containsAll(schema.keySet()), text);
        assertTrue(Stream.of("type", "anyOf", "$ref").anyMatch(schema::containsKey), text);
        final JsonValue type = schema.get("type");
        if (type instanceof final JsonArray types) {
            assertTrue(SIMPLE_TYPES.containsAll(getStrings(types)), text);
        } else if (type instanceof final JsonString single && "array".equals(single.getString())) {
            assertTrue(schema.containsKey("items"), text);
        } else if (type instanceof final JsonString single && "object".equals(single.getString())) {
            assertClosedObject(schema);
        }
        if (schema.containsKey("enum") && schema.getJsonArray("enum").contains(JsonValue.NULL)) {
            assertTrue(type instanceof final JsonArray types && getStrings(types).contains("null"), text);
        }
    }

    /** Check that an object has properties, requires them all, and allows no others. */
    private static void assertClosedObject(final JsonObject schema)
    {
        final String text = schema.toString();
        assertFalse(schema.getJsonObject("properties").isEmpty(), text);
        assertEquals(schema.getJsonObject("properties").keySet(), getStrings(schema.getJsonArray("required")), text);
        assertEquals(JsonValue.FALSE, schema.get("additionalProperties"), text);
    }

    private static Set<String> getStrings(final JsonArray array)
    {
        return array.getValuesAs(JsonString::getString).stream().collect(Collectors.toSet());
    }
}
