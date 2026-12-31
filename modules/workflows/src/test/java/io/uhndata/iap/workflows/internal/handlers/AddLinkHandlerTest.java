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
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mockito;

import io.uhndata.iap.content.models.Content;
import io.uhndata.iap.links.api.LinkManager;
import io.uhndata.iap.links.models.Link;
import io.uhndata.iap.links.models.LinkDefinition;
import io.uhndata.iap.links.models.Linkable;
import io.uhndata.iap.workflows.api.InvalidPayloadException;
import io.uhndata.iap.workflows.api.WorkflowDefinitionException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.api.WorkflowFailedException;
import io.uhndata.iap.workflows.models.Activity;
import io.uhndata.iap.workflows.models.WorkflowFixture;
import io.uhndata.iap.workflows.testing.RecordingTaskContext;
import io.uhndata.iap.workflows.testing.RecordingTaskContext.RecordedRole;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * Unit tests for {@link AddLinkHandler}: what it links, when it links nothing, and what it refuses.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class AddLinkHandlerTest
{
    private static final String SOURCE = "/Schemas/study/v1";

    private static final String HOST = "/Schemas/study/v2";

    /** The event entry that names what to link to. */
    private static final String ENTRY = "source";

    private static final String COPIED_FROM = "copiedFrom";

    private static final String LABEL_FROM = "labelFrom";

    private static final String UNIQUE = "uniqueLabel";

    private static final String KIND = "kind";

    private static final String AMENDMENT = "Amendment";

    private final SlingContext sling = new SlingContext();

    private final LinkManager linkTypes = Mockito.mock(LinkManager.class);

    private AddLinkHandler handler;

    private final ResourceResolver resolver = Mockito.mock(ResourceResolver.class);

    private final Activity activity = WorkflowFixture.activity();

    private final Resource host = Mockito.mock(Resource.class);

    private final Linkable linkable = Mockito.mock(Linkable.class);

    private final Content source = Mockito.mock(Content.class);

    @BeforeEach
    void setUp()
    {
        final Resource resource = Mockito.mock(Resource.class);
        Mockito.when(resource.adaptTo(Content.class)).thenReturn(this.source);
        Mockito.when(resource.getPath()).thenReturn(SOURCE);
        Mockito.when(this.resolver.getResource(SOURCE)).thenReturn(resource);
        Mockito.when(this.host.adaptTo(Linkable.class)).thenReturn(this.linkable);
        Mockito.when(this.host.getPath()).thenReturn(HOST);
        Mockito.when(this.activity.get("to")).thenReturn(ENTRY);
        Mockito.when(this.activity.get("linkType")).thenReturn(COPIED_FROM);
        Mockito.when(this.linkTypes.getDefinition(COPIED_FROM)).thenReturn(Mockito.mock(LinkDefinition.class));
        this.sling.registerService(LinkManager.class, this.linkTypes);
        this.handler = this.sling.registerInjectActivateService(AddLinkHandler.class);
    }

    @Test
    void hasItsAdvertisedName()
    {
        assertEquals(AddLinkHandler.HANDLER_NAME, this.handler.getName());
    }

    @Test
    void linksToWhatTheEventNames() throws WorkflowException, PersistenceException
    {
        this.handler.execute(context(Map.of(ENTRY, SOURCE)));

        Mockito.verify(this.linkable).addLink(this.source, COPIED_FROM, null);
    }

    @Test
    void namesTheLinkByItsTypeForTheHistory() throws WorkflowException, PersistenceException
    {
        final RecordingTaskContext linking = context(Map.of(ENTRY, SOURCE));

        this.handler.execute(linking);

        assertEquals(List.of(new RecordedRole(HOST, "linked as copiedFrom")), linking.getRoles());
    }

    @Test
    void namesTheLinkByItsLabelTooForTheHistory() throws WorkflowException, PersistenceException
    {
        Mockito.when(this.activity.get(LABEL_FROM)).thenReturn(KIND);
        final RecordingTaskContext linking = context(Map.of(ENTRY, SOURCE, KIND, AMENDMENT));

        this.handler.execute(linking);

        assertEquals(List.of(new RecordedRole(HOST, "linked as copiedFrom: Amendment")), linking.getRoles());
    }

    @Test
    void labelsTheLinkAsTheActivitySays() throws WorkflowException, PersistenceException
    {
        Mockito.when(this.activity.get("linkLabel")).thenReturn("first draft");

        this.handler.execute(context(Map.of(ENTRY, SOURCE)));

        Mockito.verify(this.linkable).addLink(this.source, COPIED_FROM, "first draft");
    }

    @Test
    void labelsTheLinkAsTheEventSays() throws WorkflowException, PersistenceException
    {
        Mockito.when(this.activity.get(LABEL_FROM)).thenReturn(KIND);

        this.handler.execute(context(Map.of(ENTRY, SOURCE, KIND, " Amendment ")));

        Mockito.verify(this.linkable).addLink(this.source, COPIED_FROM, AMENDMENT);
    }

    @Test
    void requiresBothTheLabelAndTheContentWhenTheEventGivesTheLabel()
    {
        Mockito.when(this.activity.get(LABEL_FROM)).thenReturn(KIND);

        assertEquals("The kind is required", refusalOf(Map.of(ENTRY, SOURCE)));
        assertEquals("The source is required", refusalOf(Map.of(KIND, AMENDMENT)));
        Mockito.verifyNoInteractions(this.linkable);
    }

    @Test
    void allowsALabelAlreadyTakenByDefault() throws WorkflowException, PersistenceException
    {
        hostHasALinkLabeled("amendment");
        Mockito.when(this.activity.get(LABEL_FROM)).thenReturn(KIND);

        this.handler.execute(context(Map.of(ENTRY, SOURCE, KIND, AMENDMENT)));

        Mockito.verify(this.linkable).addLink(this.source, COPIED_FROM, AMENDMENT);
    }

    @Test
    void refusesALabelAlreadyTakenWhenItHasToBeUnique()
    {
        hostHasALinkLabeled("amendment");
        Mockito.when(this.activity.get(LABEL_FROM)).thenReturn(KIND);
        Mockito.when(this.activity.get(UNIQUE)).thenReturn(true);

        assertEquals("There is already one called Amendment", refusalOf(Map.of(ENTRY, SOURCE, KIND, AMENDMENT)));

        Mockito.verify(this.linkable, Mockito.never()).addLink(this.source, COPIED_FROM, AMENDMENT);
    }

    @Test
    void allowsAnotherLabelWhenItHasToBeUnique() throws WorkflowException, PersistenceException
    {
        hostHasALinkLabeled("amendment");
        Mockito.when(this.activity.get(LABEL_FROM)).thenReturn(KIND);
        Mockito.when(this.activity.get(UNIQUE)).thenReturn(true);

        this.handler.execute(context(Map.of(ENTRY, SOURCE, KIND, "Renewal")));

        Mockito.verify(this.linkable).addLink(this.source, COPIED_FROM, "Renewal");
    }

    @Test
    void allowsAnyNumberOfLinksWithoutALabel() throws WorkflowException, PersistenceException
    {
        Mockito.when(this.activity.get(UNIQUE)).thenReturn(true);

        this.handler.execute(context(Map.of(ENTRY, SOURCE)));

        Mockito.verify(this.linkable).addLink(this.source, COPIED_FROM, null);
    }

    @Test
    void refusesToLinkContentToItself()
    {
        final Resource same = Mockito.mock(Resource.class);
        Mockito.when(same.getPath()).thenReturn(HOST);
        Mockito.when(this.resolver.getResource(HOST)).thenReturn(same);

        assertEquals(HOST + " cannot be linked to itself", refusalOf(Map.of(ENTRY, HOST)));
    }

    @Test
    void linksNothingWhenTheEventNamesNothing() throws WorkflowException, PersistenceException
    {
        final RecordingTaskContext unnamed = context(Map.of());
        this.handler.execute(unnamed);
        // Blank, or something other than text, as for any entry an event gives
        this.handler.execute(context(Map.of(ENTRY, " ")));
        this.handler.execute(context(Map.of(ENTRY, 12)));

        Mockito.verifyNoInteractions(this.linkable);
        assertEquals(List.of(), unnamed.getRoles());
    }

    @Test
    void needsALinkTypeAndWhatItLinksTo()
    {
        Mockito.when(this.activity.get("linkType")).thenReturn(null);
        assertThrows(WorkflowDefinitionException.class, () -> this.handler.execute(context(Map.of(ENTRY, SOURCE))));

        Mockito.when(this.activity.get("linkType")).thenReturn(COPIED_FROM);
        Mockito.when(this.activity.get("to")).thenReturn(null);
        assertThrows(WorkflowDefinitionException.class, () -> this.handler.execute(context(Map.of(ENTRY, SOURCE))));
    }

    @Test
    void needsALinkTypeThatIsDefined()
    {
        Mockito.when(this.activity.get("linkType")).thenReturn("copyOf");

        assertThrows(WorkflowDefinitionException.class, () -> this.handler.execute(context(Map.of(ENTRY, SOURCE))));
        Mockito.verifyNoInteractions(this.linkable);
    }

    @Test
    void refusesToLinkToWhatIsNotThere()
    {
        assertThrows(InvalidPayloadException.class,
            () -> this.handler.execute(context(Map.of(ENTRY, "/Schemas/study/v9"))));
    }

    @Test
    void failsWhileWhatIsThereCannotBeRead()
    {
        // adaptTo answers null for a moment while the models are registered again
        final Resource unreadable = Mockito.mock(Resource.class);
        Mockito.when(unreadable.getPath()).thenReturn("/elsewhere");
        Mockito.when(this.resolver.getResource("/elsewhere")).thenReturn(unreadable);
        assertThrows(WorkflowFailedException.class,
            () -> this.handler.execute(context(Map.of(ENTRY, "/elsewhere"))));

        Mockito.when(this.host.adaptTo(Linkable.class)).thenReturn(null);
        assertThrows(WorkflowFailedException.class, () -> this.handler.execute(context(Map.of(ENTRY, SOURCE))));
    }

    @Test
    void refusesALinkItsTypeForbids()
    {
        Mockito.when(this.linkable.addLink(this.source, COPIED_FROM, null))
            .thenThrow(new IllegalArgumentException("Not of a required type"));

        assertThrows(InvalidPayloadException.class, () -> this.handler.execute(context(Map.of(ENTRY, SOURCE))));
    }

    @Test
    void failsWhileLinksCannotBeWritten()
    {
        Mockito.when(this.linkable.addLink(this.source, COPIED_FROM, null))
            .thenThrow(new IllegalStateException("No links service"));

        assertThrows(PersistenceException.class, () -> this.handler.execute(context(Map.of(ENTRY, SOURCE))));
    }

    /** The host also has a link without a label, which no label can clash with. */
    private void hostHasALinkLabeled(final String label)
    {
        final Link unlabeled = Mockito.mock(Link.class);
        final Link labeled = Mockito.mock(Link.class);
        Mockito.when(labeled.getLabel()).thenReturn(label);
        Mockito.when(this.linkable.getLinks(COPIED_FROM)).thenReturn(List.of(unlabeled, labeled));
    }

    private String refusalOf(final Map<String, Object> payload)
    {
        return assertThrows(InvalidPayloadException.class, () -> this.handler.execute(context(payload))).getMessage();
    }

    private RecordingTaskContext context(final Map<String, Object> payload)
    {
        return RecordingTaskContext.aimedAt(this.host)
            .forEvent("createVersion", payload)
            .performing(this.activity)
            .resolvingThrough(this.resolver)
            .build();
    }
}
