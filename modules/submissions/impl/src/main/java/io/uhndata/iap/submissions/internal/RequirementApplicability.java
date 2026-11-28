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
package io.uhndata.iap.submissions.internal;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashMap;
import java.util.Map;

import io.uhndata.iap.schemas.models.Requirement;
import io.uhndata.iap.submissions.models.Submission;

/**
 * Decides whether a requirement applies to a submission, for the answer operands that read its questions. Deciding
 * evaluates the requirement's condition, and the answer operands in it may ask about other requirements in turn.
 *
 * <p>A requirement counts as applying while its own decision is under way. Two requirements whose conditions read
 * each other's answers then end the chain instead of looping.</p>
 *
 * <p>Each decision is kept until the outermost one ends, so a chain decides each requirement once. A decision made
 * while some requirement only counted as applying is not kept: it holds only inside that chain.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
final class RequirementApplicability
{
    /** The chain of decisions this thread is making. Removed when its outermost decision ends. */
    private final ThreadLocal<Chain> chains = ThreadLocal.withInitial(Chain::new);

    /**
     * Whether a requirement applies to a submission.
     *
     * @param requirement the requirement holding a question that an answer operand reads
     * @param submission the submission holding the answer
     * @return {@code true} if the requirement's condition holds, or its decision is already under way
     */
    boolean isApplicable(final Requirement requirement, final Submission submission)
    {
        final Chain chain = this.chains.get();
        try {
            return chain.decide(requirement, submission);
        } finally {
            if (chain.isIdle()) {
                this.chains.remove();
            }
        }
    }

    /**
     * The decisions under way in one thread, and the ones made since the outermost began.
     *
     * @version $Id$
     * @since 0.1.0
     */
    private static final class Chain
    {
        /** The decisions under way, the innermost first. */
        private final Deque<Decision> underWay = new ArrayDeque<>();

        /** What was decided, by requirement path. */
        private final Map<String, Boolean> decided = new HashMap<>();

        boolean decide(final Requirement requirement, final Submission submission)
        {
            final String path = requirement.getPath();
            if (this.underWay.stream().anyMatch(decision -> decision.path.equals(path))) {
                this.underWay.forEach(Decision::markAssumed);
                return true;
            }
            final Boolean known = this.decided.get(path);
            if (known != null) {
                return known;
            }
            final Decision decision = new Decision(path);
            this.underWay.push(decision);
            try {
                final boolean applies = submission.isApplicable(requirement);
                if (!decision.assumed) {
                    this.decided.put(path, applies);
                }
                return applies;
            } finally {
                this.underWay.pop();
            }
        }

        boolean isIdle()
        {
            return this.underWay.isEmpty();
        }
    }

    /**
     * One decision under way.
     *
     * @version $Id$
     * @since 0.1.0
     */
    private static final class Decision
    {
        private final String path;

        /** Whether some requirement counted as applying while this was decided. */
        private boolean assumed;

        Decision(final String path)
        {
            this.path = path;
        }

        void markAssumed()
        {
            this.assumed = true;
        }
    }
}
