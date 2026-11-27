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
package io.uhndata.iap.categories;

import java.io.IOException;
import java.util.List;
import java.util.Set;
import java.util.stream.Stream;

import jakarta.json.JsonObject;
import jakarta.json.JsonString;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;

import io.uhndata.iap.workflows.testing.ShippedWorkflows;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Checks what the shipped category workflows say: each admits administrators only, uses the generic content steps,
 * and draws the same process in its diagram as in its descriptor.
 *
 * @version $Id$
 * @since 0.1.0
 */
class CategoryWorkflowsTest
{
    private static final Set<String> TARGETS = Set.of("cat/CategoriesHomepage", "cat/Category");

    private static final Set<String> HANDLERS =
        Set.of("createContent", "updateContent", "moveContent", "addTag", "removeTag", "delete");

    private ShippedWorkflows shipped;

    @BeforeEach
    void setUp() throws IOException
    {
        this.shipped = ShippedWorkflows.of(CategoryWorkflowsTest.class);
    }

    @Test
    void theModuleShipsAWorkflowForEachChangeToACategory()
    {
        assertEquals(List.of("createCategory", "createSubcategory", "deleteCategory", "moveCategory",
            "reopenCategory", "retireCategory", "updateCategory"), this.shipped.names());
    }

    @Test
    void everyDefinitionIsAimedAtTheTreeAndAdmitsOnlyAdministrators()
    {
        for (final String name : this.shipped.names()) {
            assertTrue(TARGETS.contains(this.shipped.targetType(name)), name);
            assertEquals(List.of("iap-administrators"), this.shipped.performers(name), name);
        }
    }

    @Test
    void everyDefinitionUsesTheGenericContentSteps()
    {
        for (final String name : this.shipped.names()) {
            assertTrue(HANDLERS.containsAll(this.shipped.handlers(name)), name);
        }
    }

    @TestFactory
    Stream<DynamicTest> everyDiagramDrawsWhatItsDescriptorDeclares()
    {
        return this.shipped.names().stream().map(name -> DynamicTest.dynamicTest(name,
            () -> assertEquals(List.of(), this.shipped.diagramDifferences(name))));
    }

    @Test
    void aCategoryIsCreatedNamedAfterItsLabel()
    {
        for (final String name : List.of("createCategory", "createSubcategory")) {
            final JsonObject create = this.shipped.firstVersion(name).getJsonObject("create");
            assertEquals(List.of("label"), create.getJsonArray("nameFrom").getValuesAs(JsonString::getString), name);
            assertEquals("cat:Category",
                create.getJsonObject("types").getJsonObject("category").getString("nodeType"), name);
        }
    }

    @Test
    void noTwoSiblingCategoriesShareALabel()
    {
        for (final String name : List.of("createCategory", "createSubcategory", "updateCategory")) {
            final JsonObject label = this.shipped.firstVersion(name).getJsonObject("update")
                .getJsonObject("fields").getJsonObject("label");
            assertTrue(label.getBoolean("unique"), name);
        }
    }

    @Test
    void aCategoryMovesOnlyWithinTheTree()
    {
        assertEquals("cat/CategoriesHomepage",
            this.shipped.firstVersion("moveCategory").getJsonObject("move").getString("within"));
    }
}
