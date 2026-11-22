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
package io.uhndata.iap.datarequirement;

import java.io.IOException;
import java.util.List;
import java.util.Set;
import java.util.stream.Stream;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;

import io.uhndata.iap.workflows.testing.ShippedWorkflows;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Checks what the shipped system workflows say. Those changing a catalogue admit administrators only and use the
 * generic steps, and every diagram draws the same process as its descriptor.
 *
 * @version $Id$
 * @since 0.1.0
 */
class DataRequirementWorkflowsTest
{
    private static final List<String> CATALOGUE_WORKFLOWS = List.of("activateCatalogueVersion",
        "reactivateCatalogueVersion", "reopenCatalogue", "retireCatalogue", "retireCatalogueVersion");

    private static final Set<String> CATALOGUE_TARGETS = Set.of("datareq/Catalogue", "datareq/CatalogueVersion");

    private static final Set<String> GENERIC_HANDLERS =
        Set.of("addTag", "removeTag", "retireActiveVersions", "checkValid");

    private ShippedWorkflows shipped;

    @BeforeEach
    void setUp() throws IOException
    {
        this.shipped = ShippedWorkflows.of(DataRequirementWorkflowsTest.class);
    }

    @Test
    void theModuleShipsTheCatalogueLifecycleAndTheSavingOfASelection()
    {
        assertEquals(Stream.concat(CATALOGUE_WORKFLOWS.stream(), Stream.of("saveDataSelection")).toList(),
            this.shipped.names());
    }

    @Test
    void onlyAdministratorsChangeACatalogue()
    {
        for (final String name : CATALOGUE_WORKFLOWS) {
            assertTrue(CATALOGUE_TARGETS.contains(this.shipped.targetType(name)), name);
            assertEquals(List.of("iap-administrators"), this.shipped.performers(name), name);
        }
    }

    @Test
    void aCatalogueChangesThroughTheGenericSteps()
    {
        for (final String name : CATALOGUE_WORKFLOWS) {
            assertTrue(GENERIC_HANDLERS.containsAll(this.shipped.handlers(name)), name);
        }
    }

    @TestFactory
    Stream<DynamicTest> everyDiagramDrawsWhatItsDescriptorDeclares()
    {
        return this.shipped.names().stream().map(name -> DynamicTest.dynamicTest(name,
            () -> assertEquals(List.of(), this.shipped.diagramDifferences(name))));
    }
}
