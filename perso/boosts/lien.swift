// Écrit le lien cra-boost: d'un fichier CSS (format de SharedBoost). Usage : swift lien.swift <css> <site> <nom>
import Foundation
let a = CommandLine.arguments
guard a.count == 4, let css = try? String(contentsOfFile: a[1], encoding: .utf8) else { print("Usage : swift lien.swift <css> <site> <nom>"); exit(64) }
let json = try JSONSerialization.data(withJSONObject: ["v": 1, "name": a[3], "host": a[2], "css": css], options: [.sortedKeys])
let packed = try (json as NSData).compressed(using: .zlib) as Data
print("cra-boost:" + packed.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: ""))
