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
package io.uhndata.iap.submissions.internal.properties;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * Tests for {@link DateTool}.
 *
 * @version $Id$
 */
class DateToolTest
{
    private final DateTool date = new DateTool();

    @Test
    void writesADateTheWayThePatternAsks()
    {
        assertEquals("3 March 2026", this.date.format("2026-03-03", "d MMMM yyyy"));
    }

    @Test
    void writesADateAndTimeTheWayThePatternAsks()
    {
        assertEquals("Tuesday 3 March", this.date.format("2026-03-03T09:30:00.000-05:00", "EEEE d MMMM"));
    }

    @Test
    void leavesWhatIsNotADateAsItIs()
    {
        assertEquals("next week", this.date.format("next week", "d MMMM yyyy"));
    }

    @Test
    void writesNothingForNoDate()
    {
        assertEquals("", this.date.format(null, "d MMMM yyyy"));
    }

    @Test
    void refusesAPatternThatIsNotOne()
    {
        assertThrows(IllegalArgumentException.class, () -> this.date.format("2026-03-03", "{"));
    }
}
