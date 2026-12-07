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

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.temporal.TemporalAccessor;
import java.util.Locale;

/**
 * Formats a date in a property template, as {@code $date.format($answers.request.startDate, 'd MMMM yyyy')}. An
 * answer is the date as stored, such as {@code 2026-03-03}; this writes it the way the template asks.
 *
 * @version $Id$
 * @since 0.1.0
 */
public final class DateTool
{
    /**
     * Writes a date with a pattern, such as {@code d MMMM yyyy} for {@code 3 March 2026}. Month and day names are in
     * English.
     *
     * @param value a date, such as {@code 2026-03-03}, or a date and time with its offset; {@code null} for none
     * @param pattern a {@link DateTimeFormatter} pattern
     * @return the date written with the pattern; the value as it is when it is not a date; empty for no value
     * @throws IllegalArgumentException if the pattern is not one, which fails the template
     */
    public String format(final String value, final String pattern)
    {
        if (value == null) {
            return "";
        }
        final DateTimeFormatter format = DateTimeFormatter.ofPattern(pattern, Locale.ENGLISH);
        try {
            return format.format(parse(value));
        } catch (final DateTimeParseException e) {
            // Not a date, so there is nothing to reformat
            return value;
        }
    }

    private static TemporalAccessor parse(final String value)
    {
        return value.length() > "yyyy-MM-dd".length() ? OffsetDateTime.parse(value) : LocalDate.parse(value);
    }
}
