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

import java.io.IOException;
import java.util.List;
import java.util.stream.Stream;

import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.TestFactory;

import io.uhndata.iap.workflows.testing.ShippedWorkflows;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

/**
 * Proves that every system workflow this module ships says the same thing in its descriptor and in its diagram.
 *
 * @version $Id$
 * @since 0.1.0
 */
class ShippedDefinitionParityTest
{
    @TestFactory
    Stream<DynamicTest> everyShippedDefinitionParsesToItsHandWrittenNodes() throws IOException
    {
        final ShippedWorkflows shipped = ShippedWorkflows.of(ShippedDefinitionParityTest.class);
        assertFalse(shipped.names().isEmpty());
        return shipped.names().stream().map(name -> DynamicTest.dynamicTest(name,
            () -> assertEquals(List.of(), shipped.diagramDifferences(name))));
    }
}
