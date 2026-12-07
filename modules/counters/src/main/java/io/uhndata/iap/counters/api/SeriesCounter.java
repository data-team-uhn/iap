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
package io.uhndata.iap.counters.api;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.ResourceResolver;
import org.jetbrains.annotations.NotNull;

/**
 * Hands out the numbers of named series, counting from 1, such as the serial numbers given to requests. A number is
 * taken in the resolver's changes, so it is handed out once they are committed. Two taken at once from one series then
 * conflict, rather than share a number, and the caller whose commit failed takes another, as the workflow engine does
 * by running a delivery again.
 *
 * @version $Id$
 * @since 0.1.0
 */
public interface SeriesCounter
{
    /**
     * Takes the next number of a series.
     *
     * @param resolver the resolver whose commit hands the number out: the engine's, in a service task
     * @param series the name of the series, made of letters, digits, hyphens and underscores, such as
     *     {@code requests}
     * @return the number taken, 1 for a series not counted before
     * @throws IllegalArgumentException if the name holds any other character
     * @throws PersistenceException if the count cannot be written
     */
    long next(@NotNull ResourceResolver resolver, @NotNull String series) throws PersistenceException;
}
