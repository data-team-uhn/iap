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

import java.util.List;
import java.util.Map;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mockito;

import io.uhndata.iap.links.api.LinkManager;
import io.uhndata.iap.links.models.LinkDefinition;
import io.uhndata.iap.links.models.Linkable;
import io.uhndata.iap.workflows.api.InvalidPayloadException;
import io.uhndata.iap.workflows.api.InvalidStateException;
import io.uhndata.iap.workflows.api.WorkflowDefinitionException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.models.Activity;
import io.uhndata.iap.workflows.models.WorkflowFixture;
import io.uhndata.iap.workflows.testing.RecordingTaskContext;
import io.uhndata.iap.workflows.testing.RecordingTaskContext.RecordedRole;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * Unit tests for {@link RemoveLinkByLabelHandler}: which links go, and what it refuses.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class RemoveLinkByLabelHandlerTest
{
    private static final String HOST = "/Schemas/study";

    private static final String FOLLOW_UP = "followUp";

    private static final String KIND = "kind";

    private static final String AMENDMENT = "Amendment";

    private final SlingContext sling = new SlingContext();

    private final LinkManager linkTypes = Mockito.mock(LinkManager.class);

    private RemoveLinkByLabelHandler handler;

    private final Activity activity = WorkflowFixture.activity();

    private final Resource host = Mockito.mock(Resource.class);

    private final Linkable linkable = Mockito.mock(Linkable.class);

    @BeforeEach
    void setUp()
    {
        Mockito.when(this.host.getPath()).thenReturn(HOST);
        Mockito.when(this.host.adaptTo(Linkable.class)).thenReturn(this.linkable);
        Mockito.when(this.linkable.removeLinks(null, FOLLOW_UP, AMENDMENT)).thenReturn(1);
        Mockito.when(this.activity.get("linkType")).thenReturn(FOLLOW_UP);
        Mockito.when(this.activity.get("labelFrom")).thenReturn(KIND);
        Mockito.when(this.linkTypes.getDefinition(FOLLOW_UP)).thenReturn(Mockito.mock(LinkDefinition.class));
        this.sling.registerService(LinkManager.class, this.linkTypes);
        this.handler = this.sling.registerInjectActivateService(RemoveLinkByLabelHandler.class);
    }

    @Test
    void hasItsAdvertisedName()
    {
        assertEquals(RemoveLinkByLabelHandler.HANDLER_NAME, this.handler.getName());
    }

    @Test
    void removesTheLinkTheEventNames() throws WorkflowException, PersistenceException
    {
        final RecordingTaskContext removing = context(Map.of(KIND, AMENDMENT));

        this.handler.execute(removing);

        Mockito.verify(this.linkable).removeLinks(null, FOLLOW_UP, AMENDMENT);
        assertEquals(List.of(new RecordedRole(HOST, "unlinked as followUp: Amendment")), removing.getRoles());
    }

    @Test
    void refusesALabelNoLinkHas()
    {
        final RecordingTaskContext removing = context(Map.of(KIND, "Renewal"));

        final InvalidStateException refusal =
            assertThrows(InvalidStateException.class, () -> this.handler.execute(removing));

        assertEquals("There is none called Renewal", refusal.getMessage());
        assertEquals(List.of(), removing.getRoles());
    }

    @Test
    void refusesAnEventWithoutTheLabel()
    {
        assertThrows(InvalidPayloadException.class, () -> this.handler.execute(context(Map.of())));

        Mockito.verifyNoInteractions(this.linkable);
    }

    @Test
    void needsToBeToldWhichEntryHoldsTheLabel()
    {
        Mockito.when(this.activity.get("labelFrom")).thenReturn(null);

        assertThrows(WorkflowDefinitionException.class, () -> this.handler.execute(context(Map.of(KIND, AMENDMENT))));

        Mockito.verifyNoInteractions(this.linkable);
    }

    @Test
    void needsALinkTypeThatIsDefined()
    {
        Mockito.when(this.activity.get("linkType")).thenReturn("followup");

        assertThrows(WorkflowDefinitionException.class, () -> this.handler.execute(context(Map.of(KIND, AMENDMENT))));

        Mockito.verifyNoInteractions(this.linkable);
    }

    private RecordingTaskContext context(final Map<String, Object> payload)
    {
        return RecordingTaskContext.aimedAt(this.host)
            .forEvent("withdrawFollowUp", payload)
            .performing(this.activity)
            .build();
    }
}
