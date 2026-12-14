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

import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentMatchers;
import org.mockito.Mockito;

import io.uhndata.iap.workflows.api.WorkflowDefinitionException;
import io.uhndata.iap.workflows.internal.EngineFixture;
import io.uhndata.iap.workflows.internal.HostAccess;
import io.uhndata.iap.workflows.models.Activity;
import io.uhndata.iap.workflows.models.WorkflowFixture;
import io.uhndata.iap.workflows.testing.RecordingTaskContext;
import io.uhndata.iap.workflows.testing.RecordingTaskContext.RecordedRole;

import static io.uhndata.iap.workflows.models.WorkflowFixture.TYPE;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * Unit tests for {@link GrantReadHandler}: admitting the people an activity names to read the host, and refusing an
 * activity that names nobody.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class GrantReadHandlerTest
{
    private static final String ACTIVITY = EngineFixture.VERSION + "/open";

    private final SlingContext context = new SlingContext();

    private final HostAccess access = Mockito.mock(HostAccess.class);

    private final GrantReadHandler handler = new GrantReadHandler(this.access);

    private Resource target;

    @BeforeEach
    void setUp()
    {
        WorkflowFixture.setUp(this.context);
        this.target = EngineFixture.createTarget(this.context);
    }

    @Test
    void hasItsAdvertisedName()
    {
        assertEquals(GrantReadHandler.HANDLER_NAME, this.handler.getName());
    }

    @Test
    void admitsEveryoneTheActivityNamesAndSaysSoInTheHistory() throws Exception
    {
        final RecordingTaskContext opening =
            context(Map.of("principals", new String[] {"iap-navigators", " ", "@creator"})).build();

        this.handler.execute(opening);

        Mockito.verify(this.access).grantRead(ArgumentMatchers.any(),
            ArgumentMatchers.argThat(host -> this.target.getPath().equals(host.getPath())),
            ArgumentMatchers.eq(List.of("iap-navigators", "@creator")));
        assertEquals(List.of(new RecordedRole(this.target.getPath(), "readable by iap-navigators, @creator")),
            opening.getRoles());
    }

    @Test
    void takesASingleNameStoredAsOneValue() throws Exception
    {
        this.handler.execute(context(Map.of("principals", "iap-navigators")).build());

        Mockito.verify(this.access).grantRead(ArgumentMatchers.any(), ArgumentMatchers.any(),
            ArgumentMatchers.eq(List.of("iap-navigators")));
    }

    @Test
    void refusesAnActivityNamingNobody()
    {
        assertThrows(WorkflowDefinitionException.class, () -> this.handler.execute(context(Map.of()).build()));
        assertThrows(WorkflowDefinitionException.class,
            () -> this.handler.execute(context(Map.of("principals", new String[] {" "})).build()));
        Mockito.verifyNoInteractions(this.access);
    }

    /**
     * Starts a task context for a {@code grantRead} activity configured with the given properties.
     *
     * @param configuration the activity's configuration
     * @return a builder for the context, for the test to add to
     */
    private RecordingTaskContext.Builder context(final Map<String, Object> configuration)
    {
        final Map<String, Object> properties = new HashMap<>(configuration);
        properties.put(TYPE, Activity.RESOURCE_TYPE);
        properties.put("elementId", "open");
        properties.put("handler", GrantReadHandler.HANDLER_NAME);
        final Resource existing = this.context.resourceResolver().getResource(ACTIVITY);
        final Activity activity = (existing != null ? existing
            : this.context.create().resource(ACTIVITY, properties)).adaptTo(Activity.class);
        return RecordingTaskContext.aimedAt(this.target).forEvent("open", Map.of()).performing(activity)
            .actingFor("admin");
    }
}
