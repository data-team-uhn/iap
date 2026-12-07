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
package io.uhndata.iap.workflows.spi;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.jetbrains.annotations.NotNull;

/**
 * Keeps what an entity derives from its own content true as the engine changes it, such as a submission's title made
 * from its answers. Every content change goes through the engine, so a value kept this way is never stale, whoever
 * made the change.
 *
 * <p>The engine calls each refresher on every entity it handles that a delivery changed, after the delivery's steps and
 * before its commit, through the engine's session. What a refresher writes commits with the delivery. A refresher that
 * throws fails the delivery, so one that can fail for a reason the delivery is not about, such as a badly written
 * template, records the problem and carries on instead.</p>
 *
 * <p>A refresher derives values; it decides nothing. A rule about what a process may do belongs in its workflow.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
public interface EntityRefresher
{
    /**
     * Whether this refresher keeps an entity's derived values up to date. Keep it to a type test.
     *
     * @param entity an entity of any type that the delivery changed
     * @return {@code true} to be asked to {@link #refresh} it
     */
    boolean handles(@NotNull Resource entity);

    /**
     * Brings an entity's derived values up to date with its content.
     *
     * @param entity an entity {@link #handles} has claimed, read through the engine's session
     * @throws PersistenceException if the entity cannot be written
     */
    void refresh(@NotNull Resource entity) throws PersistenceException;
}
