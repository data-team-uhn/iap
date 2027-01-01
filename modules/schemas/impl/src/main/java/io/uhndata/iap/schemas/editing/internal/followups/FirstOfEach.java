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
package io.uhndata.iap.schemas.editing.internal.followups;

import java.util.HashSet;
import java.util.Set;
import java.util.function.Predicate;

import io.uhndata.iap.content.models.Content;

/**
 * Keeps the first model of each piece of content in a stream. Reading content twice gives two models that are not
 * equal, so {@code distinct()} would keep both. Each instance remembers what it has seen, so it filters one stream.
 *
 * @param <T> the model
 * @version $Id$
 * @since 0.1.0
 */
final class FirstOfEach<T extends Content> implements Predicate<T>
{
    private final Set<String> seen = new HashSet<>();

    @Override
    public boolean test(final T content)
    {
        return this.seen.add(content.getPath());
    }
}
