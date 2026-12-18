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
import java.util.Map;
import java.util.TreeSet;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link FlowNodeTypeMatcher}, {@link FlowNodeTypeCandidate} and {@link ElementSignature}.
 *
 * @version $Id$
 * @since 0.1.0
 */
class FlowNodeTypeMatcherTest
{
    private static final String SERVICE_TASK = "serviceTask";

    private static final String ADD_TAG = "addTag";

    private static final FlowNodeTypeCandidate GENERIC = candidate("ServiceTask", null, null, 0, true);

    private static final FlowNodeTypeCandidate TAGGING = candidate("AddTag", null, ADD_TAG, 10, true);

    @Test
    void picksTheHighestPriorityAmongTheEntriesThatAcceptTheElement()
    {
        final FlowNodeTypeMatcher matcher = new FlowNodeTypeMatcher(List.of(GENERIC, TAGGING));

        assertEquals(TAGGING, matcher.match(task(List.of(), List.of(ADD_TAG), "")).winner());
        assertEquals(GENERIC, matcher.match(task(List.of(), List.of("setState"), "")).winner());
    }

    @Test
    void requiresTheChildElementAnEntryNames()
    {
        final FlowNodeTypeCandidate timed = candidate("Timed", "timerEventDefinition", null, 5, true);
        final FlowNodeTypeMatcher matcher = new FlowNodeTypeMatcher(List.of(timed));

        assertEquals(timed, matcher.match(task(List.of("timerEventDefinition"), List.of(), "")).winner());
        assertNull(matcher.match(task(List.of(), List.of(), "")).winner());
    }

    @Test
    void breaksATieByNameThenByPath()
    {
        final FlowNodeTypeCandidate first = candidate("z/Alpha", null, null, 0, true);
        final FlowNodeTypeCandidate samePriority = candidate("a/Beta", null, null, 0, true);
        final FlowNodeTypeCandidate sameName = candidate("zz/Alpha", null, null, 0, true);

        assertEquals(first, new FlowNodeTypeMatcher(List.of(sameName, samePriority, first))
            .match(task(List.of(), List.of(), "")).winner());
    }

    @Test
    void consultsTheUnusableEntriesThatOutrankTheWinner()
    {
        final FlowNodeTypeCandidate broken = candidate("Broken", null, null, 20, false);
        final FlowNodeTypeCandidate outranked = candidate("Outranked", null, null, -1, false);

        final FlowNodeTypeMatcher.Match match = new FlowNodeTypeMatcher(List.of(outranked, GENERIC, TAGGING, broken))
            .match(task(List.of(), List.of(), ""));

        assertEquals(GENERIC, match.winner());
        assertEquals(List.of(broken), match.passedOver());
        assertEquals(List.of(broken, GENERIC), match.consulted().toList());
    }

    @Test
    void consultsNothingForAnElementNoEntryMatches()
    {
        final FlowNodeTypeMatcher.Match match = new FlowNodeTypeMatcher(List.of(TAGGING))
            .match(task(List.of(), List.of(), ADD_TAG));

        assertNull(match.winner());
        assertEquals(0, match.consulted().count());
    }

    @Test
    void consultsTheEntryAGenericTaskNamesByAttribute()
    {
        final FlowNodeTypeMatcher matcher = new FlowNodeTypeMatcher(List.of(GENERIC, TAGGING));

        assertEquals(List.of(GENERIC, TAGGING),
            matcher.match(task(List.of(), List.of(), ADD_TAG)).consulted().toList());
        assertEquals(List.of(GENERIC), matcher.match(task(List.of(), List.of(), "other")).consulted().toList());
        // The entry the element itself chose reads its own parameters, whatever the attribute says
        assertEquals(List.of(TAGGING),
            matcher.match(task(List.of(), List.of(ADD_TAG), ADD_TAG)).consulted().toList());
    }

    @Test
    void readsAnEntryByPropertyName()
    {
        final FlowNodeTypeCandidate entry = read("handlers/AddTag", Map.of("xmlElement", "bpmn:serviceTask",
            "xmlChildElement", "bpmn:timerEventDefinition", "xmlExtensionElement", "iap:addTag",
            "jcrNodeType", "wf:Activity", "jcr:uuid", "id-1", "jcr:lastModified", "2026-12-15T10:00:00.000Z"));

        assertEquals(new FlowNodeTypeCandidate("handlers/AddTag", SERVICE_TASK, "timerEventDefinition", ADD_TAG, 3,
            true, "handlers/AddTag@id-1@2026-12-15T10:00:00.000Z"), entry);
        assertEquals("AddTag", entry.name());
    }

    @Test
    void readsAnEntryThatLacksWhatAStoredNodeNeedsAsUnusable()
    {
        final FlowNodeTypeCandidate noIdentity =
            read("NoUuid", Map.of("xmlElement", SERVICE_TASK, "jcrNodeType", "wf:Activity"));

        assertFalse(noIdentity.usable());
        assertEquals("NoUuid@@", noIdentity.fingerprint());
        assertFalse(read("NoType", Map.of("xmlElement", SERVICE_TASK, "jcr:uuid", "id-2")).usable());
        assertTrue(read("Whole",
            Map.of("xmlElement", SERVICE_TASK, "jcr:uuid", "id-3", "jcrNodeType", "wf:Activity")).usable());
    }

    @Test
    void readsNoEntryWhereNoElementIsNamed()
    {
        assertNull(read("Nothing", Map.of("jcrNodeType", "wf:Activity")));
    }

    @Test
    void writesASignatureWithItsNamesSorted()
    {
        assertEquals("serviceTask|child:a,b|ext:c,d|handler:x|y",
            task(List.of("b", "a"), List.of("d", "c"), "x|y").toString());
    }

    @Test
    void readsASignatureBackFromItsLine()
    {
        final ElementSignature everything =
            task(List.of("timerEventDefinition", "script"), List.of(ADD_TAG, "setState"), "odd|handler:\nname");
        final ElementSignature nothing = task(List.of(), List.of(), "");

        assertEquals(everything, ElementSignature.parse(everything.toString()));
        assertEquals(nothing, ElementSignature.parse(nothing.toString()));
    }

    @Test
    void refusesALineThatIsNoSignature()
    {
        assertThrows(IllegalArgumentException.class, () -> ElementSignature.parse("serviceTask|ext:addTag"));
    }

    private static FlowNodeTypeCandidate read(final String path, final Map<String, String> properties)
    {
        return FlowNodeTypeCandidate.of(path, properties::get, 3);
    }

    private static FlowNodeTypeCandidate candidate(final String path, final String child, final String extension,
        final long priority, final boolean usable)
    {
        return new FlowNodeTypeCandidate(path, SERVICE_TASK, child, extension, priority, usable, path);
    }

    private static ElementSignature task(final List<String> children, final List<String> extensions,
        final String handler)
    {
        return new ElementSignature(SERVICE_TASK, new TreeSet<>(children), new TreeSet<>(extensions), handler);
    }
}
