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

import java.util.Map;

import org.apache.sling.api.resource.LoginException;
import org.apache.sling.api.resource.ModifiableValueMap;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ResourceResolverFactory;
import org.apache.sling.api.resource.ValueMap;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mockito;

import io.uhndata.iap.workflows.api.WorkflowDefinitionException;
import io.uhndata.iap.workflows.models.Activity;
import io.uhndata.iap.workflows.testing.RecordingTaskContext;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * Two numberings at once, on a real repository, each in a session that does not see the other's count.
 *
 * @version $Id$
 */
@ExtendWith(SlingContextExtension.class)
class AssignSerialNumberRaceTest
{
    private static final String FIRST_HOST = "/Requests/one";

    private static final String SECOND_HOST = "/Requests/two";

    private static final String COUNTER = "/Counters/IA-";

    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_OAK);

    private final AssignSerialNumberHandler handler = new AssignSerialNumberHandler();

    private ResourceResolver first;

    private ResourceResolver second;

    @BeforeEach
    void setUp() throws PersistenceException, LoginException
    {
        this.context.create().resource("/Requests");
        this.context.create().resource(FIRST_HOST);
        this.context.create().resource(SECOND_HOST);
        this.context.create().resource(COUNTER, "last", 41L);
        this.context.resourceResolver().commit();
        final ResourceResolverFactory factory = this.context.getService(ResourceResolverFactory.class);
        this.first = factory.getServiceResourceResolver(null);
        this.second = factory.getServiceResourceResolver(null);
    }

    @AfterEach
    void tearDown()
    {
        this.first.close();
        this.second.close();
    }

    @Test
    void withoutAClaimTwoNextNumbersMergeSilently() throws PersistenceException
    {
        // Each counts on from what it read, and both write the same value
        this.first.getResource(COUNTER).adaptTo(ModifiableValueMap.class).put("last", 42L);
        this.second.getResource(COUNTER).adaptTo(ModifiableValueMap.class).put("last", 42L);

        this.first.commit();
        this.second.commit();

        assertEquals(42L, this.read(COUNTER).get("last", Long.class));
    }

    @Test
    void theSecondNumberingConflictsAndTakesTheNextNumberWhenRunAgain() throws Exception
    {
        this.handler.execute(numbering(this.first, FIRST_HOST));
        this.handler.execute(numbering(this.second, SECOND_HOST));
        this.first.commit();

        assertThrows(PersistenceException.class, this.second::commit);

        // As the engine runs the loser again: from a fresh view, which holds the winner's count
        this.second.revert();
        this.second.refresh();
        this.handler.execute(numbering(this.second, SECOND_HOST));
        this.second.commit();
        assertEquals("IA-42", this.read(FIRST_HOST).get("serialNumber", String.class));
        assertEquals("IA-43", this.read(SECOND_HOST).get("serialNumber", String.class));
    }

    private static RecordingTaskContext numbering(final ResourceResolver resolver, final String host)
    {
        final Activity activity = Mockito.mock(Activity.class);
        try {
            // It decides what it acts on as the model does
            Mockito.doCallRealMethod().when(activity).actsOn(Mockito.any());
        } catch (final WorkflowDefinitionException e) {
            throw new AssertionError("Stubbing a method never runs it", e);
        }
        Mockito.when(activity.get("prefix", String.class)).thenReturn("IA-");
        return RecordingTaskContext.aimedAt(resolver.getResource(host)).forEvent("send", Map.of())
            .performing(activity).build();
    }

    private ValueMap read(final String path)
    {
        this.context.resourceResolver().refresh();
        return this.context.resourceResolver().getResource(path).getValueMap();
    }
}
