
import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";
import * as path from "node:path";

// Завантаження Proto3-контракту
const PROTO_PATH = path.resolve("api/service.proto");

const packageDefinition = protoLoader.loadSync(PROTO_PATH, {
    keepCase: true,
    longs: String,
    enums: String,
    defaults: true,
    oneofs: true,
});

const proto = grpc.loadPackageDefinition(packageDefinition) as any;

const applicationService =
    proto.smartcampus.applications.v1.ApplicationService;

// Формування Protobuf Timestamp
function timestamp() {
    const now = Date.now();

    return {
        seconds: Math.floor(now / 1000).toString(),
        nanos: (now % 1000) * 1000000,
    };
}

// Тестова база даних
const applications = new Map<string, any>();

applications.set("1001", {
    id: "1001",
    student_id: "501",
    type: "CERTIFICATE",
    title: "Certificate request",
    description: "Please provide a student certificate.",
    status: "DRAFT",
    created_at: timestamp(),
    updated_at: timestamp(),
});

// Дозволені переходи між статусами
const transitions: Record<string, string[]> = {
    DRAFT: ["SUBMITTED", "CANCELLED"],
    SUBMITTED: ["UNDER_REVIEW", "CANCELLED"],
    UNDER_REVIEW: ["APPROVED", "REJECTED"],
    APPROVED: [],
    REJECTED: [],
    CANCELLED: [],
};

// Підписники на оновлення статусу
const subscribers = new Map<string, Set<any>>();

// RPC 1: Отримання заяви за ID
function getApplication(call: any, callback: any) {
    const id = String(call.request.application_id);
    const application = applications.get(id);

    console.log(`[GET] Application ID: ${id}`);

    if (!application) {
        return callback({
            code: grpc.status.NOT_FOUND,
            message: "Application not found",
        });
    }

    callback(null, application);
}

// RPC 2: Зміна статусу заяви
function changeApplicationStatus(call: any, callback: any) {
    const id = String(call.request.application_id);
    const newStatus = call.request.status;
    const application = applications.get(id);

    if (!application) {
        return callback({
            code: grpc.status.NOT_FOUND,
            message: "Application not found",
        });
    }

    const previousStatus = application.status;

    if (!transitions[previousStatus]?.includes(newStatus)) {
        return callback({
            code: grpc.status.FAILED_PRECONDITION,
            message: `Invalid transition: ${previousStatus} -> ${newStatus}`,
        });
    }

    if (
        newStatus === "REJECTED" &&
        !call.request.rejection_reason?.trim()
    ) {
        return callback({
            code: grpc.status.INVALID_ARGUMENT,
            message: "Rejection reason is required",
        });
    }

    application.status = newStatus;
    application.updated_at = timestamp();

    if (newStatus === "UNDER_REVIEW") {
        application.review = {
            reviewer_id: "701",
            rejection_reason: "",
        };
    }

    if (newStatus === "REJECTED") {
        application.review = {
            reviewer_id: "701",
            rejection_reason: call.request.rejection_reason,
        };
    }

    const event = {
        application_id: id,
        previous_status: previousStatus,
        current_status: newStatus,
        changed_at: application.updated_at,
    };

    // Надсилання події всім підписникам
    subscribers.get(id)?.forEach((subscriber) => {
        subscriber.write(event);
    });

    console.log(
        `[STATUS] ${id}: ${previousStatus} -> ${newStatus}`
    );

    callback(null, application);
}

// RPC 3: Потокове отримання оновлень статусу
function watchApplicationStatus(call: any) {
    const id = String(call.request.application_id);

    if (!applications.has(id)) {
        call.destroy(
            Object.assign(new Error("Application not found"), {
                code: grpc.status.NOT_FOUND,
                details: "Application not found",
            })
        );
        return;
    }

    if (!subscribers.has(id)) {
        subscribers.set(id, new Set());
    }

    subscribers.get(id)!.add(call);

    console.log(`[STREAM] Client subscribed to application ${id}`);

    const cleanup = () => {
        subscribers.get(id)?.delete(call);

        if (subscribers.get(id)?.size === 0) {
            subscribers.delete(id);
        }
    };

    call.on("cancelled", cleanup);
    call.on("close", cleanup);
    call.on("error", cleanup);
}

// Створення gRPC-сервера
const server = new grpc.Server();

server.addService(applicationService.service, {
    getApplication,
    changeApplicationStatus,
    watchApplicationStatus,
});

// Запуск сервера
const ADDRESS = "127.0.0.1:50051";

server.bindAsync(
    ADDRESS,
    grpc.ServerCredentials.createInsecure(),
    (error, port) => {
        if (error) {
            console.error("Server startup error:", error);
            process.exit(1);
        }

        console.log("====================================");
        console.log(" SmartCampus gRPC Server");
        console.log("====================================");
        console.log(`Address: 127.0.0.1:${port}`);
        console.log("Service: ApplicationService");
        console.log("Test application ID: 1001");
        console.log("Initial status: DRAFT");
        console.log("Server is ready!");
        console.log("====================================");
    }
);
