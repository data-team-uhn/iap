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
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ValueMap;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.counters.api.SeriesCounter;
import io.uhndata.iap.workflows.api.WorkflowDefinitionException;
import io.uhndata.iap.workflows.internal.EngineFixture;
import io.uhndata.iap.workflows.models.Activity;
import io.uhndata.iap.workflows.models.WorkflowFixture;
import io.uhndata.iap.workflows.testing.RecordingTaskContext;
import io.uhndata.iap.workflows.testing.RecordingTaskContext.RecordedRole;

import static io.uhndata.iap.workflows.models.WorkflowFixture.TYPE;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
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

    private static final String SERIES = "series";

    private static final String PREFIX = "prefix";

    private static final String REQUESTS = "requests";

    private final SlingContext context = new SlingContext();

    private final InMemorySeriesCounter counter = new InMemorySeriesCounter();

    private AssignSerialNumberHandler handler;

    private Resource target;

    @BeforeEach
    void setUp()
    {
        WorkflowFixture.setUp(this.context);
        this.target = EngineFixture.createTarget(this.context);
        this.context.registerService(SeriesCounter.class, this.counter);
        this.handler = this.context.registerInjectActivateService(AssignSerialNumberHandler.class);
    }

    @Test
    void hasItsAdvertisedName()
    {
        assertEquals("assignSerialNumber", this.handler.getName());
    }

    @Test
    void numbersTheHostWithThePrefixAndTheFirstNumberOfItsSeriesPadded() throws Exception
    {
        this.handler.execute(this.numbering(Map.of(SERIES, REQUESTS, PREFIX, "IA-", "digits", "5")).build());

        assertEquals("IA-00001", this.serialNumberOf(this.target));
        assertEquals(1L, this.counter.lastOf(REQUESTS));
    }

    @Test
    void padsNothingWhenTheActivitySetsNoDigits() throws Exception
    {
        this.handler.execute(this.numbering(Map.of(SERIES, REQUESTS, PREFIX, "IA-")).build());

        assertEquals("IA-1", this.serialNumberOf(this.target));
    }

    @Test
    void sharesTheCountOfItsSeriesWhateverThePrefix() throws Exception
    {
        this.handler.execute(this.numbering(Map.of(SERIES, REQUESTS, PREFIX, "IA-")).build());
        final Resource another = this.context.create().resource(this.target.getPath() + "-another");
        this.handler.execute(RecordingTaskContext.aimedAt(another).forEvent("send", Map.of())
            .performing(this.activity(Map.of(SERIES, REQUESTS, PREFIX, "TO-"))).build());

        assertEquals("TO-2", this.serialNumberOf(another));
    }

    @Test
    void keepsTheNumberTheHostHas() throws Exception
    {
        this.context.create().resource(this.target.getPath() + "-numbered", SERIAL_NUMBER, "IA-00007");
        final Resource numbered = this.context.resourceResolver().getResource(this.target.getPath() + "-numbered");

        this.handler.execute(RecordingTaskContext.aimedAt(numbered).forEvent("send", Map.of())
            .performing(this.activity(Map.of(SERIES, REQUESTS, PREFIX, "IA-"))).build());

        assertEquals("IA-00007", this.serialNumberOf(numbered));
        assertEquals(0L, this.counter.lastOf(REQUESTS));
    }

    @Test
    void writesTheNumberInThePropertyTheActivityNames() throws Exception
    {
        this.handler.execute(this.numbering(Map.of(SERIES, REQUESTS, PREFIX, "TO-", "property", "title")).build());

        final ValueMap host = this.context.resourceResolver().getResource(this.target.getPath()).getValueMap();
        assertEquals("TO-1", host.get("title", String.class));
        assertFalse(host.containsKey(SERIAL_NUMBER));
    }

    @Test
    void keepsTheValueTheHostHasInThePropertyTheActivityNames() throws Exception
    {
        this.context.create().resource(this.target.getPath() + "-titled", "title", "My day off");
        final Resource titled = this.context.resourceResolver().getResource(this.target.getPath() + "-titled");

        this.handler.execute(RecordingTaskContext.aimedAt(titled).forEvent("send", Map.of())
            .performing(this.activity(Map.of(SERIES, REQUESTS, "property", "title"))).build());

        assertEquals("My day off", titled.getValueMap().get("title", String.class));
        assertEquals(0L, this.counter.lastOf(REQUESTS));
    }

    @Test
    void namesTheNumberForTheHistory() throws Exception
    {
        final RecordingTaskContext numbering = this.numbering(Map.of(SERIES, REQUESTS, PREFIX, "IA-")).build();

        this.handler.execute(numbering);

        assertEquals(List.of(new RecordedRole(this.target.getPath(), "numbered IA-1")), numbering.getRoles());
    }

    @Test
    void numbersTheHostWithTheDigitsAloneWithoutAPrefix() throws Exception
    {
        this.handler.execute(this.numbering(Map.of(SERIES, REQUESTS, "digits", "5")).build());

        assertEquals("00001", this.serialNumberOf(this.target));
    }

    @Test
    void takesAnEmptyPrefixAsNone() throws Exception
    {
        this.handler.execute(this.numbering(Map.of(SERIES, REQUESTS, PREFIX, "")).build());

        assertEquals("1", this.serialNumberOf(this.target));
    }

    @Test
    void takesAPrefixOfAnyCharacters() throws Exception
    {
        this.handler.execute(this.numbering(Map.of(SERIES, REQUESTS, PREFIX, "IA/")).build());

        assertEquals("IA/1", this.serialNumberOf(this.target));
    }

    @Test
    void refusesAnActivityNamingNoSeries()
    {
        assertThrows(WorkflowDefinitionException.class,
            () -> this.handler.execute(this.numbering(Map.of(PREFIX, "IA-")).build()));
        assertThrows(WorkflowDefinitionException.class,
            () -> this.handler.execute(this.numbering(Map.of(SERIES, "", PREFIX, "IA-")).build()));
        assertFalse(this.target.getValueMap().containsKey(SERIAL_NUMBER));
    }

    @Test
    void refusesASeriesThatCannotNameItsCounter()
    {
        assertThrows(WorkflowDefinitionException.class,
            () -> this.handler.execute(this.numbering(Map.of(SERIES, "requests/2026")).build()));
        assertFalse(this.target.getValueMap().containsKey(SERIAL_NUMBER));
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

    /** Counts each series in memory, and refuses a name with a slash, as the repository's counter does. */
    private static final class InMemorySeriesCounter implements SeriesCounter
    {
        private final Map<String, Long> counts = new HashMap<>();

        @Override
        public long next(final ResourceResolver resolver, final String series)
        {
            if (series.contains("/")) {
                throw new IllegalArgumentException("Not a series name: " + series);
            }
            return this.counts.merge(series, 1L, Long::sum);
        }

        long lastOf(final String series)
        {
            return this.counts.getOrDefault(series, 0L);
        }
    }
}
