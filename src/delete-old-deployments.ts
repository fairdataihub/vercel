import { Vercel } from "@vercel/sdk";
import { env } from "./env.js";

/**
 * Initialize Vercel SDK client with authentication token
 */
const vercel = new Vercel({
  bearerToken: env.VERCEL_TOKEN,
});

/**
 * Helper function to add a random delay between API requests to avoid rate limits.
 * Delays between 3-5 seconds to prevent hitting Vercel API rate limits.
 *
 * @returns Promise that resolves after a random delay
 */
function delay(): Promise<void> {
  return new Promise((resolve) => {
    // Random delay between 3 and 5 seconds (3000-5000ms)
    const milliseconds = Math.floor(Math.random() * 2000) + 3000;
    console.log(
      `⏳ Waiting ${milliseconds} milliseconds before next request...`
    );
    setTimeout(resolve, milliseconds);
  });
}

/**
 * Main function that deletes old deployments from all projects in the Vercel account/team.
 *
 * This script:
 * 1. Fetches all projects in the account/team
 * 2. For each project, retrieves deployments filtered by TARGET_ENVIRONMENT (production/preview)
 * 3. Keeps the latest deployment and deletes all older ones
 * 4. Includes rate limiting delays between API requests
 *
 * @throws {Error} If the script fails at any point, it will log the error and exit with code 1
 */
async function main() {
  console.log("=== Vercel Account Management Scripts ===\n");
  console.log(`Environment: ${env.NODE_ENV}`);
  console.log(`Team ID: ${env.VERCEL_TEAM_ID || "Personal account"}\n`);

  try {
    // Step 1: Retrieve all projects from the Vercel account/team
    console.log("📋 Fetching list of projects...");
    const projects = await vercel.projects.getProjects({
      teamId: env.VERCEL_TEAM_ID,
      limit: "100",
    });
    console.log(
      `✅ Successfully fetched ${projects.projects.length} project(s)\n`
    );

    // Extract only the essential project information we need
    const minimizedProjects = projects.projects.map((project) => {
      return {
        id: project.id,
        name: project.name,
        nodeVersion: project.nodeVersion,
        framework: project.framework,
      };
    });

    console.log(`🔄 Processing ${minimizedProjects.length} project(s)...\n`);

    // Step 2: Process each project and delete old deployments
    for (let i = 0; i < minimizedProjects.length; i++) {
      const project = minimizedProjects[i];
      console.log(
        `\n📦 [${i + 1}/${minimizedProjects.length}] Processing project: ${
          project.name
        } (ID: ${project.id})`
      );

      // Get the target environment (production or preview) from environment variables
      const target = env.TARGET_ENVIRONMENT;

      // Fetch deployments for this project, filtered by target environment
      const deployments = await vercel.deployments.getDeployments({
        projectId: project.id,
        target: target,
        limit: 100,
      });

      const latestDeployments = deployments.deployments ?? [];

      console.log(
        `   Found ${latestDeployments.length} deployment(s) for ${target} environment`
      );

      // Keep the latest deployment - remove it from the deletion list
      // The first deployment in the list is the most recent one
      if (target === "production") {
        latestDeployments.shift();
      }

      const deploymentsToProcess = latestDeployments.length;

      console.log(
        `   Processing ${deploymentsToProcess} deployment(s) (excluding latest)`
      );

      // Skip if there are no old deployments to delete
      if (deploymentsToProcess === 0) {
        console.log(
          `   ⏭️  No deployments to process for project: ${project.name}`
        );
        continue;
      }

      // Step 3: Delete each old deployment with rate limiting
      for (let j = 0; j < latestDeployments.length; j++) {
        const deployment = latestDeployments[j];
        const deploymentId = deployment.uid;

        console.log(
          `   🔍 [${
            j + 1
          }/${deploymentsToProcess}] Processing deployment: ${deploymentId}`
        );

        // Add delay before each API request to avoid rate limits
        await delay();

        // Delete the deployment
        console.log(`   🔄 Deleting deployment: ${deploymentId}`);
        await vercel.deployments.deleteDeployment({
          id: deploymentId,
        });

        console.log(`   ✅ Successfully deleted deployment: ${deploymentId}`);
      }

      console.log(`   ✨ Completed processing project: ${project.name}`);
    }

    console.log("\n=== Done! ===");
  } catch (error) {
    console.error("❌ Script failed:", error);
    process.exit(1);
  }
}

// Execute the main function
main();
