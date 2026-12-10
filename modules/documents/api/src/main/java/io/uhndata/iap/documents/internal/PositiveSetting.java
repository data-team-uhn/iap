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

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.uhndata.iap.errortracking.api.ErrorContext;
import io.uhndata.iap.errortracking.api.ErrorLogger;

/**
 * Reads a configured amount that only makes sense above zero, such as a timeout or an age.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class PositiveSetting
{
    private static final Logger LOGGER = LoggerFactory.getLogger(PositiveSetting.class);

    private PositiveSetting()
    {
        // Utility
    }

    /**
     * Returns a configured amount, or its default when it is not above zero. A value of zero or less is a mistake
     * in the configuration, so it is reported for an administrator to fix.
     *
     * @param configured the configured amount
     * @param fallback the default
     * @param name the setting's name, for the report
     * @param owner the component reading it, for the report
     * @return the amount to use
     */
    static long read(final long configured, final long fallback, final String name, final Class<?> owner)
    {
        if (configured > 0) {
            return configured;
        }
        LOGGER.warn("Ignoring {} {} in the configuration of {}; using {}", name, configured, owner.getSimpleName(),
            fallback);
        ErrorLogger.logProblem("A setting of zero or less is ignored", ErrorContext.of(owner, "activate")
            .with("setting", name).with("value", configured));
        return fallback;
    }
}
