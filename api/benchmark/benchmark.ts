
import { performance } from "node:perf_hooks";
import { Application } from "../generated/service";

const application = Application.fromPartial({
    id: 1001,
    studentId: 501,
    type: 1,
    title: "Certificate request",
    description: "Please provide a student certificate.",
    status: 2,
    createdAt: new Date("2026-12-02T10:00:00Z"),
    updatedAt: new Date("2026-12-02T10:05:00Z")
});

const json = JSON.stringify(Application.toJSON(application));
const protobuf = Application.encode(application).finish();

const jsonSize = Buffer.byteLength(json, "utf8");
const protobufSize = protobuf.length;

const ratio = jsonSize / protobufSize;
const saving = (1 - protobufSize / jsonSize) * 100;

const iterations = 100000;

function benchmark(action: () => unknown): number {
    for (let i = 0; i < 1000; i++) {
        action();
    }

    const start = performance.now();

    for (let i = 0; i < iterations; i++) {
        action();
    }

    return performance.now() - start;
}

const jsonEncode = benchmark(() =>
    JSON.stringify(Application.toJSON(application))
);

const jsonDecode = benchmark(() =>
    Application.fromJSON(JSON.parse(json))
);

const protoEncode = benchmark(() =>
    Application.encode(application).finish()
);

const protoDecode = benchmark(() =>
    Application.decode(protobuf)
);

console.log("========================================");
console.log(" SMARTCAMPUS - JSON VS PROTOBUF");
console.log("========================================");
console.log("Iterations:", iterations);

console.table([
    {
        Format: "JSON",
        Bytes: jsonSize,
        "Encode (ms)": jsonEncode.toFixed(2),
        "Decode (ms)": jsonDecode.toFixed(2)
    },
    {
        Format: "Protobuf",
        Bytes: protobufSize,
        "Encode (ms)": protoEncode.toFixed(2),
        "Decode (ms)": protoDecode.toFixed(2)
    }
]);

console.log("Compression ratio:", ratio.toFixed(2) + "x");
console.log("Traffic saving:", saving.toFixed(2) + "%");
console.log("========================================");
