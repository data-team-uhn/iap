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
package io.uhndata.iap.emailnotifications.internal;

import java.lang.reflect.Field;
import java.util.Map;
import java.util.concurrent.CompletableFuture;

import jakarta.mail.internet.MimeMessage;

import org.apache.sling.api.resource.Resource;
import org.apache.sling.commons.messaging.mail.MailService;
import org.apache.sling.commons.messaging.mail.MessageBuilder;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;

import io.uhndata.iap.notifications.api.NotificationContext;
import io.uhndata.iap.notifications.api.Recipient;
import io.uhndata.iap.templates.spi.TemplateVariablesProvider;
import io.uhndata.iap.templates.testing.TestTemplateVariables;
import io.uhndata.iap.templates.testing.TestTextTemplates;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Tests for {@link EmailDelivery}. The message builder is a mock, and the tests read back the subject, the addresses
 * and the bodies it was given.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ExtendWith(SlingContextExtension.class)
class EmailDeliveryTest
{
    private static final String TEMPLATE = "/libs/iap/notificationTemplates/approved";

    /** A module offering what any template can read about a subject, two names of which the notification also has. */
    private static final TemplateVariablesProvider STUDY = subject -> Map.of(
        "study", Map.of("phase", "II"), "days", "many", "event", "studied");

    /** The template's child holding the email rendering. */
    private static final String EMAIL = TEMPLATE + "/email";

    // JCR-backed: a template is read through the JCR API, from nt:file children
    private final SlingContext context = new SlingContext(ResourceResolverType.JCR_MOCK);

    private final EmailDelivery delivery = new EmailDelivery(new TestTextTemplates(),
        new TestTemplateVariables(STUDY));

    private MailService mailService;

    private MessageBuilder builder;

    private Resource submission;

    /** Somebody with a full account: a name and an address. */
    private Recipient requester;

    @BeforeEach
    void setUp() throws Exception
    {
        this.submission = this.context.create().resource("/Submissions/one", "title", "A long weekend");
        this.requester = this.account("the-requester", "The Requester", "requester@example.com");
        this.mailService = Mockito.mock(MailService.class);
        // RETURNS_SELF, so that the builder's calls chain
        this.builder = Mockito.mock(MessageBuilder.class, Mockito.RETURNS_SELF);
        Mockito.when(this.builder.build()).thenReturn(Mockito.mock(MimeMessage.class));
        Mockito.when(this.mailService.getMessageBuilder()).thenReturn(this.builder);
        Mockito.when(this.mailService.sendMessage(Mockito.any()))
            .thenReturn(CompletableFuture.completedFuture(null));
        final Field field = EmailDelivery.class.getDeclaredField("mailService");
        field.setAccessible(true);
        field.set(this.delivery, this.mailService);
    }

    /** Installs a template whose email rendering has both bodies. */
    private void template()
    {
        this.context.create().resource(TEMPLATE, Map.of("jcr:primaryType", "sling:Folder"));
        this.context.create().resource(EMAIL, Map.of(
            "jcr:primaryType", "sling:Folder",
            "senderAddress", "platform@example.com",
            "senderName", "The Platform",
            "subject", "Your request ${subjectTitle} was ${event}"));
        this.file(EMAIL + "/bodyTemplate.txt", "text/plain",
            "Your request ${subjectTitle} was ${event}. It is at ${subjectPath}.");
        this.file(EMAIL + "/bodyTemplate.html", "text/html",
            "<p>Your request ${subjectTitle} was ${event}.</p>");
    }

    /**
     * One person with an account, as the platform reads them.
     *
     * @param userId their user id
     * @param fullname their recorded name, or {@code null} for an account that does not say
     * @param address their email address, or {@code null} for an account carrying none
     * @return a recipient carrying that account
     */
    private Recipient account(final String userId, final String fullname, final String address)
    {
        final String home = "/home/users/" + userId;
        final Resource accountResource = fullname == null
            ? this.context.create().resource(home)
            : this.context.create().resource(home, Map.of("rep:fullname", fullname));
        if (address != null) {
            this.context.create().resource(home + "/profile", Map.of("email", address));
        }
        return new Recipient(userId, accountResource);
    }

    private void file(final String path, final String mimeType, final String body)
    {
        this.context.create().resource(path, Map.of("jcr:primaryType", "nt:file"));
        this.context.create().resource(path + "/jcr:content", Map.of(
            "jcr:primaryType", "nt:resource", "jcr:mimeType", mimeType, "jcr:data", body));
    }

    private NotificationContext notification(final String urgency, final String templatePath)
    {
        return NotificationContext.about(this.submission)
            .becauseOf("approved")
            .urgency(urgency)
            .using(templatePath)
            .build();
    }

    @Test
    void buildsAndSendsTheMessageTheTemplateDescribes() throws Exception
    {
        this.template();

        assertTrue(this.delivery.deliver(
            this.notification(NotificationContext.IMMEDIATE_URGENCY, TEMPLATE), this.requester));

        final ArgumentCaptor<String> subject = ArgumentCaptor.forClass(String.class);
        Mockito.verify(this.builder).subject(subject.capture());
        assertEquals("Your request A long weekend was approved", subject.getValue());

        Mockito.verify(this.builder).to("requester@example.com", "The Requester");
        Mockito.verify(this.builder).from("platform@example.com", "The Platform");
        Mockito.verify(this.mailService).sendMessage(Mockito.any());
    }

    @Test
    void alwaysOffersTheSubjectsOwnDetailsToTheTemplate() throws Exception
    {
        this.template();

        this.delivery.deliver(this.notification(NotificationContext.IMMEDIATE_URGENCY, TEMPLATE), this.requester);

        final ArgumentCaptor<String> text = ArgumentCaptor.forClass(String.class);
        Mockito.verify(this.builder).text(text.capture());
        assertTrue(text.getValue().contains("/Submissions/one"), text.getValue());
        assertTrue(text.getValue().contains("A long weekend"), text.getValue());
        assertTrue(text.getValue().contains("approved"), text.getValue());
    }

    @Test
    void interpolatesWhateverTheNotificationCarries() throws Exception
    {
        this.context.create().resource(TEMPLATE, Map.of("jcr:primaryType", "sling:Folder"));
        this.context.create().resource(EMAIL, Map.of(
            "jcr:primaryType", "sling:Folder",
            "senderAddress", "platform@example.com",
            "subject", "Approved for ${days} days"));
        this.file(EMAIL + "/bodyTemplate.txt", "text/plain", "That is ${days} days off.");

        this.delivery.deliver(NotificationContext.about(this.submission)
            .becauseOf("approved")
            .using(TEMPLATE)
            .with("days", 3)
            .build(), this.requester);

        final ArgumentCaptor<String> subject = ArgumentCaptor.forClass(String.class);
        Mockito.verify(this.builder).subject(subject.capture());
        assertEquals("Approved for 3 days", subject.getValue());
    }

    @Test
    void readsWhatThePlatformOffersAboutTheSubject() throws Exception
    {
        this.context.create().resource(TEMPLATE, Map.of("jcr:primaryType", "sling:Folder"));
        this.context.create().resource(EMAIL, Map.of(
            "jcr:primaryType", "sling:Folder",
            "senderAddress", "platform@example.com",
            "subject", "Phase ${study.phase} on $date.format('2026-03-03', 'd MMMM yyyy')"));
        this.file(EMAIL + "/bodyTemplate.txt", "text/plain", "Body");

        this.delivery.deliver(this.notification(NotificationContext.IMMEDIATE_URGENCY, TEMPLATE), this.requester);

        final ArgumentCaptor<String> subject = ArgumentCaptor.forClass(String.class);
        Mockito.verify(this.builder).subject(subject.capture());
        assertEquals("Phase II on 3 March 2026", subject.getValue());
    }

    @Test
    void letsTheNotificationAndTheEventOverWhatThePlatformOffers() throws Exception
    {
        this.context.create().resource(TEMPLATE, Map.of("jcr:primaryType", "sling:Folder"));
        this.context.create().resource(EMAIL, Map.of(
            "jcr:primaryType", "sling:Folder",
            "senderAddress", "platform@example.com",
            "subject", "${event} for ${days} days"));
        this.file(EMAIL + "/bodyTemplate.txt", "text/plain", "Body");

        this.delivery.deliver(NotificationContext.about(this.submission)
            .becauseOf("approved")
            .using(TEMPLATE)
            .with("days", 3)
            .build(), this.requester);

        final ArgumentCaptor<String> subject = ArgumentCaptor.forClass(String.class);
        Mockito.verify(this.builder).subject(subject.capture());
        assertEquals("approved for 3 days", subject.getValue());
    }

    // SecureUberspector has to allow the calls on the subject resource and its ValueMap
    @Test
    void letsWordingReadTheSubjectItself() throws Exception
    {
        final Resource referenced = this.context.create().resource("/Submissions/two",
            "title", "A long weekend", "reference", "REQ-42");
        this.context.create().resource(TEMPLATE, Map.of("jcr:primaryType", "sling:Folder"));
        this.context.create().resource(EMAIL, Map.of(
            "jcr:primaryType", "sling:Folder",
            "senderAddress", "platform@example.com",
            "subject", "${subjectResource.valueMap.get('reference')} at ${subjectResource.path}"));
        this.file(EMAIL + "/bodyTemplate.txt", "text/plain", "Body");

        this.delivery.deliver(NotificationContext.about(referenced)
            .becauseOf("approved")
            .using(TEMPLATE)
            .build(), this.requester);

        final ArgumentCaptor<String> subject = ArgumentCaptor.forClass(String.class);
        Mockito.verify(this.builder).subject(subject.capture());
        assertEquals("REQ-42 at /Submissions/two", subject.getValue());
    }

    @Test
    void declinesAnythingThatIsNotImmediate() throws Exception
    {
        this.template();

        assertFalse(this.delivery.deliver(
            this.notification(NotificationContext.BATCHED_URGENCY, TEMPLATE), this.requester));

        Mockito.verify(this.mailService, Mockito.never()).sendMessage(Mockito.any());
    }

    @Test
    void declinesSomebodyWithNoAddress()
    {
        this.template();

        assertFalse(this.delivery.deliver(this.notification(NotificationContext.IMMEDIATE_URGENCY, TEMPLATE),
            this.account("unlisted", "Nobody", null)));
        assertFalse(this.delivery.deliver(this.notification(NotificationContext.IMMEDIATE_URGENCY, TEMPLATE),
            this.account("blank", "Nobody", "  ")));
    }

    @Test
    void declinesANotificationWithNoTemplate()
    {
        assertFalse(this.delivery.deliver(this.notification(NotificationContext.IMMEDIATE_URGENCY, null),
            this.requester));
    }

    @Test
    void declinesATemplateThatIsNotThere()
    {
        assertFalse(this.delivery.deliver(
            this.notification(NotificationContext.IMMEDIATE_URGENCY, "/libs/iap/notificationTemplates/gone"),
            this.requester));
    }

    @Test
    void declinesATemplateWithNoEmailRendering()
    {
        this.context.create().resource(TEMPLATE, Map.of(
            "jcr:primaryType", "sling:Folder",
            "uiMessage", "Only the in-app list shows this one"));

        assertFalse(this.delivery.deliver(
            this.notification(NotificationContext.IMMEDIATE_URGENCY, TEMPLATE), this.requester));
        Mockito.verify(this.mailService, Mockito.never()).sendMessage(Mockito.any());
    }

    // The email child has no sender address and no subject
    @Test
    void reportsATemplateItCannotRead()
    {
        this.context.create().resource(TEMPLATE, Map.of("jcr:primaryType", "sling:Folder"));
        this.context.create().resource(EMAIL, Map.of("jcr:primaryType", "sling:Folder"));

        assertFalse(this.delivery.deliver(
            this.notification(NotificationContext.IMMEDIATE_URGENCY, TEMPLATE), this.requester));
    }
}
