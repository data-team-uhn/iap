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
package io.uhndata.iap.storednotifications.internal;

import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

import javax.jcr.Node;
import javax.jcr.RepositoryException;

import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.uhndata.iap.errortracking.api.ErrorContext;
import io.uhndata.iap.errortracking.api.ErrorLogger;
import io.uhndata.iap.notifications.api.NotificationContext;
import io.uhndata.iap.storednotifications.api.StoredNotifications;
import io.uhndata.iap.templates.api.TemplateException;
import io.uhndata.iap.templates.api.TemplateVariables;
import io.uhndata.iap.templates.api.TextTemplate;
import io.uhndata.iap.templates.api.TextTemplates;

/**
 * Writes the message a stored notification shows, from its template folder's {@code uiMessage}, or else from the
 * subject's name and the event.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = MessageRenderer.class)
public class MessageRenderer
{
    private static final Logger LOGGER = LoggerFactory.getLogger(MessageRenderer.class);

    private static final String TITLE_PROPERTY = "title";

    /** The reference through which a subject names the schema version it was made from, as a submission does. */
    private static final String SCHEMA_VERSION_PROPERTY = "schemaVersion";

    private final TextTemplates templates;

    private final TemplateVariables templateVariables;

    /** Each template parsed once, by its text. */
    private final Map<String, TextTemplate> parsed = new ConcurrentHashMap<>();

    /** The templates whose failure was recorded already. */
    private final Set<String> reported = ConcurrentHashMap.newKeySet();

    /**
     * Binds what fills in the templates.
     *
     * @param templates parses and fills in the {@code uiMessage} templates
     * @param templateVariables what the platform offers a template about the notification's subject
     */
    @Activate
    public MessageRenderer(@Reference final TextTemplates templates,
        @Reference final TemplateVariables templateVariables)
    {
        this.templates = templates;
        this.templateVariables = templateVariables;
    }

    /**
     * The message to store. It is the template folder's {@code uiMessage} filled in, or else the subject's
     * title and the event name, such as {@code A long weekend: approved}.
     *
     * @param notification what happened
     * @return the message, or {@code null} if there is no {@code uiMessage} and the subject has no title
     */
    public String render(final NotificationContext notification)
    {
        final String rendered = render(notification,
            templateText(notification, StoredNotifications.UI_MESSAGE_PROPERTY));
        if (rendered != null) {
            return rendered;
        }
        final String title = nameOf(notification.getSubject());
        return title.isBlank() ? null : title + ": " + notification.getEvent();
    }

    /**
     * The headline to store: the template folder's {@code uiHeadline} filled in, the sentence without the subject, for
     * a list that names the subject apart.
     *
     * @param notification what happened
     * @return the headline, or {@code null} if there is no {@code uiHeadline} or it cannot be filled in
     */
    public String renderHeadline(final NotificationContext notification)
    {
        return render(notification, templateText(notification, StoredNotifications.UI_HEADLINE_PROPERTY));
    }

    /**
     * What to call a notification's subject: its title, or, while it has none, what kind of thing it is, such as the
     * title of the schema a submission answers.
     *
     * @param subject what the notification is about
     * @return a name; empty if the subject is neither titled nor of a titled kind
     */
    public String nameOf(final Resource subject)
    {
        final String title = subject.getValueMap().get(TITLE_PROPERTY, "");
        return title.isBlank() ? kindOf(subject) : title;
    }

    /**
     * The title of what a subject was made from: the schema whose version its {@code schemaVersion} names.
     *
     * @param subject what the notification is about
     * @return the title; empty if the subject names no schema version, or its schema has no title
     */
    private static String kindOf(final Resource subject)
    {
        final Node node = subject.adaptTo(Node.class);
        try {
            if (node != null && node.hasProperty(SCHEMA_VERSION_PROPERTY)) {
                final Node schema = node.getSession()
                    .getNodeByIdentifier(node.getProperty(SCHEMA_VERSION_PROPERTY).getString()).getParent();
                return schema.hasProperty(TITLE_PROPERTY) ? schema.getProperty(TITLE_PROPERTY).getString() : "";
            }
        } catch (final RepositoryException e) {
            // A schema version that cannot be read names nothing, and the subject goes untitled
            LOGGER.debug("Could not read what {} was made from: {}", subject.getPath(), e.getMessage());
        }
        return "";
    }

    /**
     * A sentence of the template filled in with the notification's values. A value is inserted as it is, so a
     * {@code $} somebody typed into it stays as typed. A template that cannot be filled in, such as one reading a value
     * the notification lacks without {@code $!}, is recorded once.
     *
     * @param notification what happened
     * @param template the sentence's template, or {@code null}
     * @return the sentence, or {@code null} without a template or when it cannot be filled in
     */
    private String render(final NotificationContext notification, final String template)
    {
        if (template == null) {
            return null;
        }
        try {
            return this.parsed.computeIfAbsent(template,
                text -> this.templates.parse("a template of " + notification.getTemplate(), text))
                .render(variables(notification));
        } catch (final TemplateException e) {
            if (this.reported.add(template)) {
                LOGGER.warn("A template of {} cannot be filled in: {}", notification.getTemplate(), e.getMessage());
                ErrorLogger.logProblem("a notification template cannot be filled in",
                    ErrorContext.of(MessageRenderer.class, "render").about(notification.getTemplate())
                        .with("reason", e.getMessage()));
            }
            return null;
        }
    }

    /**
     * One property of the notification's template folder, read through the subject's session.
     *
     * @param notification what happened
     * @param property the property, such as {@code uiMessage}
     * @return its text, or {@code null} if the notification names no template, the folder is missing, or it has no
     *         such property
     */
    public String templateText(final NotificationContext notification, final String property)
    {
        final String template = notification.getTemplate();
        if (template == null) {
            return null;
        }
        final Resource folder = notification.getSubject().getResourceResolver().getResource(template);
        return folder == null ? null : folder.getValueMap().get(property, String.class);
    }

    /**
     * The values a message can use: what the platform offers about the subject, the notification's own variables, and
     * {@code subjectPath}, {@code subjectTitle} and {@code event}. Each replaces a value of the same name before it.
     *
     * @param notification what happened
     * @return the values, by variable name
     */
    private Map<String, Object> variables(final NotificationContext notification)
    {
        final Map<String, Object> variables = this.templateVariables.of(notification.getSubject());
        variables.putAll(notification.getVariables());
        variables.put("subjectPath", notification.getSubject().getPath());
        variables.put("subjectTitle", nameOf(notification.getSubject()));
        variables.put("event", notification.getEvent());
        return variables;
    }
}
