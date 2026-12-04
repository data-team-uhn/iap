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
package io.uhndata.iap.auth.keys.api;

/**
 * A key that cannot be given: the repository cannot be read or written, the algorithm is unknown, or the stored key
 * cannot be decoded or was generated for another algorithm. Whatever the key signs cannot be signed until this is
 * fixed, which usually means the instance is deployed wrong.
 *
 * @version $Id$
 * @since 0.1.0
 */
public class KeyUnavailableException extends Exception
{
    private static final long serialVersionUID = 1L;

    /**
     * A key that cannot be given, and why.
     *
     * @param message what went wrong
     * @param cause the failure behind it
     */
    public KeyUnavailableException(final String message, final Throwable cause)
    {
        super(message, cause);
    }

    /**
     * A key that cannot be given, with no failure behind it.
     *
     * @param message what went wrong
     */
    public KeyUnavailableException(final String message)
    {
        super(message);
    }
}
