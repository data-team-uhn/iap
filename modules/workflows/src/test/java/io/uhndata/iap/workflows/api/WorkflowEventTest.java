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
package io.uhndata.iap.workflows.api;

import java.util.HashMap;
import java.util.Map;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit tests for {@link WorkflowEvent}.
 *
 * @version $Id$
 * @since 0.1.0
 */
class WorkflowEventTest
{
    @Test
    void exposesNameAndPayload()
    {
        final WorkflowEvent event = new WorkflowEvent("create", Map.of("title", "A workflow"));

        assertEquals("create", event.getName());
        assertEquals(Map.of("title", "A workflow"), event.getPayload());
        assertEquals("A workflow", event.get("title"));
        assertNull(event.get("missing"));
    }

    @Test
    void isDetachedFromTheMapItWasBuiltFrom()
    {
        final Map<String, Object> source = new HashMap<>(Map.of("title", "Before"));
        final WorkflowEvent event = new WorkflowEvent("create", source);
        source.put("title", "After");

        assertEquals("Before", event.get("title"));
        assertThrows(UnsupportedOperationException.class, () -> event.getPayload().put("title", "Hacked"));
    }

    @Test
    void isAMessageByItsOwnNameOrMarkedAsOne()
    {
        assertTrue(new WorkflowEvent("changeRoute", Map.of()).isMessage("changeRoute"));
        assertTrue(new WorkflowEvent(WorkflowEvent.MESSAGE_PREFIX + "changeRoute", Map.of()).isMessage("changeRoute"));
        assertFalse(new WorkflowEvent("complete", Map.of()).isMessage("changeRoute"));
        assertFalse(new WorkflowEvent("complete", Map.of()).isMessage(null));
    }
}
