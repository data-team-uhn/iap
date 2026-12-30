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

import java.util.List;
import java.util.TreeSet;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * Unit tests for the line an {@link ElementSignature} is stored as.
 *
 * @version $Id$
 * @since 0.1.0
 */
class ElementSignatureTest
{
    @Test
    void writesItsNamesSorted()
    {
        assertEquals("serviceTask|child:a,b|ext:c,d|handler:x|y",
            task(List.of("b", "a"), List.of("d", "c"), "x|y").toString());
    }

    @Test
    void readsItselfBackFromItsLine()
    {
        final ElementSignature everything =
            task(List.of("timerEventDefinition", "script"), List.of("addTag", "setState"), "odd|handler:\nname");
        final ElementSignature nothing = task(List.of(), List.of(), "");

        assertEquals(everything, ElementSignature.parse(everything.toString()));
        assertEquals(nothing, ElementSignature.parse(nothing.toString()));
    }

    @Test
    void refusesALineThatIsNoSignature()
    {
        assertThrows(IllegalArgumentException.class, () -> ElementSignature.parse("serviceTask|ext:addTag"));
    }

    private static ElementSignature task(final List<String> children, final List<String> extensions,
        final String handler)
    {
        return new ElementSignature("serviceTask", new TreeSet<>(children), new TreeSet<>(extensions), handler);
    }
}
