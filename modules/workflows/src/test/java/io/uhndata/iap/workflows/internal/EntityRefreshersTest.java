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
package io.uhndata.iap.workflows.internal;

import java.util.ArrayList;
import java.util.List;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;

import io.uhndata.iap.workflows.spi.EntityRefresher;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * Tests for {@link EntityRefreshers}: each entity reaches the refreshers of its type, and only those.
 *
 * @version $Id$
 */
@ExtendWith(SlingContextExtension.class)
class EntityRefreshersTest
{
    private static final String TYPE = "sling:resourceType";

    private final SlingContext context = new SlingContext(ResourceResolverType.RESOURCERESOLVER_MOCK);

    @Test
    void handsEachEntityToTheRefreshersThatHandleIt() throws PersistenceException
    {
        final Recording submissions = new Recording("sub/Submission");
        final Recording schemas = new Recording("sch/Schema");
        this.context.registerService(EntityRefresher.class, submissions);
        this.context.registerService(EntityRefresher.class, schemas);
        final Resource submission = this.context.create().resource("/Submissions/one", TYPE, "sub/Submission");
        final Resource category = this.context.create().resource("/Categories/one", TYPE, "cat/Category");

        refreshers().refresh(List.of(submission, category));

        assertEquals(List.of("/Submissions/one"), submissions.refreshed);
        assertEquals(List.of(), schemas.refreshed);
    }

    @Test
    void refreshesNothingWhileNoRefresherIsRegistered()
    {
        final Resource submission = this.context.create().resource("/Submissions/one", TYPE, "sub/Submission");

        assertDoesNotThrow(() -> refreshers().refresh(List.of(submission)));
    }

    @Test
    void failsWithARefresherThatCannotWrite()
    {
        this.context.registerService(EntityRefresher.class, new EntityRefresher()
        {
            @Override
            public boolean handles(final Resource entity)
            {
                return true;
            }

            @Override
            public void refresh(final Resource entity) throws PersistenceException
            {
                throw new PersistenceException("refused");
            }
        });
        final Resource submission = this.context.create().resource("/Submissions/one", TYPE, "sub/Submission");

        assertThrows(PersistenceException.class, () -> refreshers().refresh(List.of(submission)));
    }

    private EntityRefreshers refreshers()
    {
        return this.context.registerInjectActivateService(EntityRefreshers.class);
    }

    /** Remembers which entities it was asked to refresh. */
    private static final class Recording implements EntityRefresher
    {
        private final String type;

        private final List<String> refreshed = new ArrayList<>();

        Recording(final String type)
        {
            this.type = type;
        }

        @Override
        public boolean handles(final Resource entity)
        {
            return entity.isResourceType(this.type);
        }

        @Override
        public void refresh(final Resource entity)
        {
            this.refreshed.add(entity.getPath());
        }
    }
}
