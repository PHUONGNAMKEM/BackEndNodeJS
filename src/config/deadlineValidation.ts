import dayjs, { Dayjs } from "dayjs";

type InputDate = string | number | Date | Dayjs | null | undefined;
type DeadlineResult = {
    valid: boolean;
    error?: string;
    startDate?: Dayjs;
    endDate?: Dayjs;
};

// Create a goal: start >= today, end >= start
const deadlineValidation = (start: InputDate, end: InputDate, now: Dayjs = dayjs()): DeadlineResult => {
    if (!start || !end) {
        return { valid: false, error: "Start date and end date are required" };
    }

    const startDate = dayjs(start).startOf("day");
    const endDate = dayjs(end).startOf("day");
    const today = now.startOf("day");

    if (!startDate.isValid() || !endDate.isValid()) {
        return { valid: false, error: "Invalid date format" };
    }

    if (startDate.isBefore(today)) {
        return { valid: false, error: "Start date cannot be in the past" };
    }

    if (endDate.isBefore(startDate)) {
        return { valid: false, error: "End date must be on or after the start date" };
    }

    return { valid: true, startDate, endDate };
}

// Update a goal / task: only the order of the two dates matters (old items may start in the past)
const updateDeadlineValidation = (start: InputDate, end: InputDate): DeadlineResult => {
    if (!start || !end) {
        return { valid: false, error: "Start date and end date are required" };
    }

    const startDate = dayjs(start).startOf("day");
    const endDate = dayjs(end).startOf("day");

    if (!startDate.isValid() || !endDate.isValid()) {
        return { valid: false, error: "Invalid date format" };
    }

    if (endDate.isBefore(startDate)) {
        return { valid: false, error: "End date must be on or after the start date" };
    }

    return { valid: true, startDate, endDate };
}

// Create a task: the due date cannot be in the past (today is allowed)
const createDeadlineValidation = (end: InputDate, now: Dayjs = dayjs()): DeadlineResult => {
    if (!end) {
        return { valid: false, error: "Due date is required" };
    }

    const endDate = dayjs(end);
    if (!endDate.isValid()) {
        return { valid: false, error: "Invalid date format" };
    }

    if (endDate.startOf("day").isBefore(now.startOf("day"))) {
        return { valid: false, error: "Due date cannot be in the past" };
    }

    return { valid: true, endDate };
}

export { deadlineValidation, updateDeadlineValidation, createDeadlineValidation };
