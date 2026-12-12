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
package io.uhndata.iap.documents.internal;

import org.osgi.service.metatype.annotations.AttributeDefinition;
import org.osgi.service.metatype.annotations.ObjectClassDefinition;

/**
 * How long {@link StaleParseJobSweeper} lets a parse job go unanswered, and keeps a settled job's record.
 *
 * @version $Id$
 * @since 0.1.0
 */
@ObjectClassDefinition(name = "Stale parse job sweeper",
    description = "Gives up on document parses that never come back, and drops old parse job records.")
public @interface StaleParseJobSweeperConfiguration
{
    /**
     * How long a job may go unanswered, and how long a settled record is kept.
     *
     * @return a number of minutes; zero or less is reported and replaced by the default
     */
    @AttributeDefinition(name = "Maximum age",
        description = "Minutes a parse may go unanswered before it is declared failed, and a finished parse's record "
            + "is kept. It must stay above the daemon's own limit on a conversion. 30 when not set.")
    long maxAgeMinutes() default StaleParseJobSweeper.DEFAULT_MAX_AGE_MINUTES;
}
