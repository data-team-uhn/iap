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
package io.uhndata.iap.workflows.internal.handlers;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ValueMap;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.workflows.api.WorkflowDefinitionException;
import io.uhndata.iap.workflows.internal.EngineFixture;
import io.uhndata.iap.workflows.models.Activity;
import io.uhndata.iap.workflows.models.WorkflowFixture;
import io.uhndata.iap.workflows.testing.RecordingTaskContext;
import io.uhndata.iap.workflows.testing.RecordingTaskContext.RecordedRole;

import static io.uhndata.iap.workflows.models.WorkflowFixture.TYPE;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * Tests for {@link AssignSerialNumberHandler}.
 *
 * @version $Id$
 */
@ExtendWith(SlingContextExtension.class)
class AssignSerialNumberHandlerTest
{
    private static final String ACTIVITY = EngineFixture.VERSION + "/number";

    private static final String SERIAL_NUMBER = "serialNumber";

    private final SlingContext context = new SlingContext();

    private final AssignSerialNumberHandler handler = new AssignSerialNumberHandler();

    private Resource target;

    @BeforeEach
    void setUp()
    {
        WorkflowFixture.setUp(this.context);
        this.target = EngineFixture.createTarget(this.context);
        this.context.create().resource("/Counters");
    }

    @Test
    void hasItsAdvertisedName()
    {
        assertEquals("assignSerialNumber", this.handler.getName());
    }

    @Test
    void numbersTheHostWithThePrefixAndTheFirstNumberPadded() throws Exception
    {
        this.handler.execute(this.numbering(Map.of("prefix", "IA-", "digits", "5")).build());

        assertEquals("IA-00001", this.serialNumberOf(this.target));
        assertEquals(1L, this.counter("IA-").get("last", Long.class));
    }

    @Test
    void countsOnFromTheLastNumberHandedOut() throws Exception
    {
        this.context.create().resource("/Counters/IA-", "last", 41L);

        this.handler.execute(this.numbering(Map.of("prefix", "IA-", "digits", "5")).build());

        assertEquals("IA-00042", this.serialNumberOf(this.target));
    }

    @Test
    void padsNothingWhenTheActivitySetsNoDigits() throws Exception
    {
        this.handler.execute(this.numbering(Map.of("prefix", "IA-")).build());

        assertEquals("IA-1", this.serialNumberOf(this.target));
    }

    @Test
    void keepsTheNumberTheHostHas() throws Exception
    {
        this.context.create().resource(this.target.getPath() + "-numbered", SERIAL_NUMBER, "IA-00007");
        final Resource numbered = this.context.resourceResolver().getResource(this.target.getPath() + "-numbered");

        this.handler.execute(RecordingTaskContext.aimedAt(numbered).forEvent("send", Map.of())
            .performing(this.activity(Map.of("prefix", "IA-"))).build());

        assertEquals("IA-00007", this.serialNumberOf(numbered));
        assertEquals(null, this.context.resourceResolver().getResource("/Counters/IA-"));
    }

    @Test
    void countsEachPrefixApart() throws Exception
    {
        this.context.create().resource("/Counters/IA-", "last", 41L);

        this.handler.execute(this.numbering(Map.of("prefix", "TO-")).build());

        assertEquals("TO-1", this.serialNumberOf(this.target));
        assertEquals(41L, this.counter("IA-").get("last", Long.class));
    }

    @Test
    void writesAClaimOfItsOwnEachTime() throws Exception
    {
        this.handler.execute(this.numbering(Map.of("prefix", "IA-")).build());
        final String first = this.counter("IA-").get("claim", String.class);
        final Resource another = this.context.create().resource(this.target.getPath() + "-another");

        this.handler.execute(RecordingTaskContext.aimedAt(another).forEvent("send", Map.of())
            .performing(this.activity(Map.of("prefix", "IA-"))).build());

        assertEquals("IA-2", this.serialNumberOf(another));
        assertNotEquals(first, this.counter("IA-").get("claim", String.class));
    }

    @Test
    void namesTheNumberForTheHistory() throws Exception
    {
        final RecordingTaskContext numbering = this.numbering(Map.of("prefix", "IA-")).build();

        this.handler.execute(numbering);

        assertEquals(List.of(new RecordedRole(this.target.getPath(), "numbered IA-1")), numbering.getRoles());
    }

    @Test
    void refusesAPrefixThatCannotNameItsSeries()
    {
        assertThrows(WorkflowDefinitionException.class,
            () -> this.handler.execute(this.numbering(Map.of("prefix", "IA/")).build()));
        assertThrows(WorkflowDefinitionException.class,
            () -> this.handler.execute(this.numbering(Map.of()).build()));
        assertFalse(this.target.getValueMap().containsKey(SERIAL_NUMBER));
    }

    @Test
    void failsWithoutTheFolderTheSeriesAreCountedIn() throws PersistenceException
    {
        this.context.resourceResolver().delete(this.context.resourceResolver().getResource("/Counters"));

        assertThrows(PersistenceException.class,
            () -> this.handler.execute(this.numbering(Map.of("prefix", "IA-")).build()));
    }

    private RecordingTaskContext.Builder numbering(final Map<String, Object> configuration)
    {
        return RecordingTaskContext.aimedAt(this.target).forEvent("send", Map.of())
            .performing(this.activity(configuration));
    }

    private Activity activity(final Map<String, Object> configuration)
    {
        final Map<String, Object> properties = new HashMap<>(configuration);
        properties.put(TYPE, Activity.RESOURCE_TYPE);
        properties.put("elementId", "number");
        properties.put("handler", AssignSerialNumberHandler.HANDLER_NAME);
        final Resource existing = this.context.resourceResolver().getResource(ACTIVITY);
        if (existing != null) {
            try {
                this.context.resourceResolver().delete(existing);
            } catch (final PersistenceException e) {
                throw new IllegalStateException(e);
            }
        }
        return this.context.create().resource(ACTIVITY, properties).adaptTo(Activity.class);
    }

    private String serialNumberOf(final Resource host)
    {
        return this.context.resourceResolver().getResource(host.getPath()).getValueMap()
            .get(SERIAL_NUMBER, String.class);
    }

    private ValueMap counter(final String series)
    {
        return this.context.resourceResolver().getResource("/Counters/" + series).getValueMap();
    }
}
