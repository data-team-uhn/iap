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

import java.util.Map;

import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

/**
 * Something that happened, in the domain's terms: a creation was requested, a task was decided, a deadline
 * passed. Nothing changes workflow state except in response to one.
 *
 * <p>An event is channel-blind. How it arrived is the business of the translator that built it. By the time the
 * {@link WorkflowEngine engine} sees it, only the {@link #getName() name} and the {@link #getPayload() payload}
 * remain, and the name is what gets matched against the message names of waiting catching events.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
public final class WorkflowEvent
{
    /**
     * What marks an event sent to a host as a message for a task waiting there, rather than an event for the host's
     * system workflows: {@code message.assessmentReady} carries the {@code assessmentReady} message. The marker keeps
     * the two apart, so a message can never be taken for a system workflow's event, or the other way round.
     */
    public static final String MESSAGE_PREFIX = "message.";

    private final String name;

    private final Map<String, Object> payload;

    /**
     * Constructor.
     *
     * @param name the domain event name, e.g. {@code create}
     * @param payload the data carried by the event; copied, and must not contain {@code null} keys or values
     */
    public WorkflowEvent(@NotNull final String name, @NotNull final Map<String, Object> payload)
    {
        this.name = name;
        this.payload = Map.copyOf(payload);
    }

    /**
     * The domain event name, matched against the {@code messageName} of the catching events workflows are waiting
     * on.
     *
     * @return an event name
     */
    @NotNull
    public String getName()
    {
        return this.name;
    }

    /**
     * The message this event carries, when its name is marked as one with the {@link #MESSAGE_PREFIX}.
     *
     * @return the message's name without the marker, or {@code null} if this event is not marked as a message
     */
    @Nullable
    public String getMarkedMessage()
    {
        return this.name.startsWith(MESSAGE_PREFIX) ? this.name.substring(MESSAGE_PREFIX.length()) : null;
    }

    /**
     * Whether this event is the named message, called by the message's own name or marked with the
     * {@link #MESSAGE_PREFIX}. A task takes a message either way.
     *
     * @param message the name of the message waited for, or {@code null} when nothing names one
     * @return {@code true} if this event is that message
     */
    public boolean isMessage(@Nullable final String message)
    {
        return message != null && (this.name.equals(message) || message.equals(getMarkedMessage()));
    }

    /**
     * The data carried by the event, e.g. the submitted form fields of the HTTP request it was translated from.
     *
     * @return an unmodifiable map, possibly empty
     */
    @NotNull
    public Map<String, Object> getPayload()
    {
        return this.payload;
    }

    /**
     * A single payload value.
     *
     * @param key the payload key
     * @return the value, or {@code null} if the payload does not carry it
     */
    @Nullable
    public Object get(@NotNull final String key)
    {
        return this.payload.get(key);
    }
}
